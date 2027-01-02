import { chmod, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import type { NumberedEpisode } from '../sonarr/seriesNumbering.js'
import { SonarrImportFileNotFoundError, type SonarrGateway } from '../sonarr/sonarrGateway.js'
import { countOutcome } from '../telemetry/business.js'
import type { AnimesFhdCatalog } from './animesFhdCatalog.js'
import { AnimesFhdError } from './animesFhdErrors.js'
import { matchEpisodes, type EntryVideo } from './episodeMatch.js'
import type { DestinationPolicy } from './honestHttp.js'
import { remuxDubbed } from './remux.js'
import type { SeriesLinks } from './seriesLinks.js'
import { assertEpisodeVideo } from './videoCheck.js'
import { downloadVideo, type VideoLimits } from './videoDownload.js'

export interface EpisodeImportDeps {
  catalog: AnimesFhdCatalog
  links: SeriesLinks
  sonarr: SonarrGateway
  /** ANIMESFHD_DOWNLOAD_DIR: this server and Sonarr see it at the same path. */
  downloadDir: string
  /** ANIMESFHD_ACCESS_TOKEN, or null. */
  accessToken: string | null
  policy: DestinationPolicy
  /** Only the tests change it. */
  pollMs?: number
  /** Only the tests change it. */
  limits?: VideoLimits
}

export interface EpisodeJob {
  seriesId: number
  /** Sonarr's episode id */
  episodeId: number
}

export type ImportStage = { state: 'downloading'; progress: number } | { state: 'converting' } | { state: 'importing' }

/** What the site serves: 720p without re-encoding, dubbed in Brazil. Sonarr's own names. */
const DECLARED_MEDIA = { quality: 'WEBDL-720p', language: 'Portuguese (Brazil)' }
const JOB_PREFIX = 'job-'
/** Sonarr moves the file out as another user of the same group. */
const SHARED_FOLDER_MODE = 0o775
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000
const CHECK_TIMEOUT_MS = 60 * 1000
const REMUX_TIMEOUT_MS = 10 * 60 * 1000
const IMPORT_TIMEOUT_MS = 10 * 60 * 1000
const POLL_MS = 2000

const isErrorCode = (error: unknown, code: string) => (error as NodeJS.ErrnoException | null)?.code === code

/** Both the match and the state are read now: the queue may have waited for hours. */
async function findMatch({ catalog, links, sonarr }: EpisodeImportDeps, { seriesId, episodeId }: EpisodeJob): Promise<{ video: EntryVideo; episode: NumberedEpisode; runtimeSeconds: number }> {
  const link = await links.find(seriesId)
  if (!link) throw new AnimesFhdError(`a série ${seriesId} não está ligada ao AnimesFHD`)
  const [entry, numbering] = await Promise.all([catalog.readEntry(link.entryId), sonarr.getSeriesNumbering(seriesId)])
  const match = matchEpisodes(entry.videos, numbering).find(({ episode }) => episode?.id === episodeId)
  if (!match?.episode) throw new AnimesFhdError(`o AnimesFHD não tem este episódio (id ${episodeId})`)
  if (match.episode.state === 'downloaded') throw new AnimesFhdError(`o episódio já tem arquivo (id ${episodeId})`)
  const { runtimeSeconds } = match.episode
  if (runtimeSeconds === null) throw new AnimesFhdError('o Sonarr não informa a duração do episódio nem a da série: não dá para conferir o vídeo')
  return { video: match.video, episode: match.episode, runtimeSeconds }
}

async function createJobFolder(downloadDir: string): Promise<string> {
  try {
    // Not recursive: a missing parent means the volume is not mounted, and Sonarr would never see the file.
    await mkdir(downloadDir).catch((error: unknown) => {
      if (!isErrorCode(error, 'EEXIST')) throw error
    })
    const folder = await mkdtemp(join(downloadDir, JOB_PREFIX))
    await chmod(folder, SHARED_FOLDER_MODE)
    return folder
  } catch (error: unknown) {
    throw new AnimesFhdError(`não consigo escrever em ${downloadDir}: confira o volume e as permissões`, { cause: error })
  }
}

const removeFolder = (folder: string) => rm(folder, { recursive: true, force: true, maxRetries: 3 })

const pad = (value: number) => String(value).padStart(2, '0')
/** Only numbers from Sonarr, never a name from the site. */
const fileNameOf = ({ seasonNumber, episodeNumber }: { seasonNumber: number; episodeNumber: number }) =>
  `S${pad(seasonNumber)}E${pad(episodeNumber)}.${DECLARED_MEDIA.quality}.mkv`

async function startImport(sonarr: SonarrGateway, { seriesId, episodeId }: EpisodeJob, folder: string, path: string): Promise<number> {
  const file = { path, seriesId, episodeIds: [episodeId], declared: DECLARED_MEDIA }
  try {
    return await countOutcome('apis.imports.started', 'sonarr', () => sonarr.startManualImport({ kind: 'folder', folder }, [file]))
  } catch (error: unknown) {
    if (!(error instanceof SonarrImportFileNotFoundError)) throw error
    throw new AnimesFhdError(`o Sonarr não vê a pasta de download: monte ${dirname(folder)} no mesmo caminho no container dele`)
  }
}

async function waitForImport(sonarr: SonarrGateway, commandId: number, pollMs: number): Promise<void> {
  const deadline = Date.now() + IMPORT_TIMEOUT_MS
  while (Date.now() < deadline) {
    // nosemgrep: own-await-in-loop — waits for one command, one question at a time
    const { state, message } = await sonarr.readCommand(commandId)
    if (state === 'completed') return
    if (state === 'failed') throw new AnimesFhdError(`o Sonarr não importou o arquivo: ${message ?? 'sem motivo'}`)
    // nosemgrep: own-await-in-loop — the pause between two questions
    await sleep(pollMs)
  }
  throw new AnimesFhdError('tempo esgotado esperando o Sonarr importar')
}

/**
 * One episode, from the site to Sonarr: link, MP4, check of the file, MKV with the audio in Portuguese, manual import. Its folder is
 * always removed. `signal` stops it until the import starts; from then on Sonarr owns the file.
 * @example await importEpisode(deps, { seriesId: 7, episodeId: 113 }, signal, (stage) => show(stage))
 */
export async function importEpisode(deps: EpisodeImportDeps, job: EpisodeJob, signal: AbortSignal, onStage: (stage: ImportStage) => void): Promise<void> {
  const { catalog, sonarr, downloadDir, accessToken, policy, pollMs = POLL_MS, limits } = deps
  const { video, episode, runtimeSeconds } = await findMatch(deps, job)
  const url = await catalog.readVideoUrl(video.id, signal)
  const folder = await createJobFolder(downloadDir)
  try {
    const [mp4, mkv] = [join(folder, 'video.mp4'), join(folder, fileNameOf(episode))]
    const downloadSignal = AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)])
    await downloadVideo(url, mp4, { signal: downloadSignal, policy, accessToken, limits, onProgress: (progress) => onStage({ state: 'downloading', progress }) })
    onStage({ state: 'converting' })
    await assertEpisodeVideo(mp4, runtimeSeconds, AbortSignal.any([signal, AbortSignal.timeout(CHECK_TIMEOUT_MS)]))
    await remuxDubbed(mp4, mkv, AbortSignal.any([signal, AbortSignal.timeout(REMUX_TIMEOUT_MS)]))
    await rm(mp4)
    signal.throwIfAborted()
    onStage({ state: 'importing' })
    await waitForImport(sonarr, await startImport(sonarr, job, folder, mkv), pollMs)
  } finally {
    await removeFolder(folder)
  }
  await assertImported(sonarr, job)
}

/** Sonarr ends the command well even when it skipped the file. */
async function assertImported(sonarr: SonarrGateway, { seriesId, episodeId }: EpisodeJob): Promise<void> {
  const { episodes } = await sonarr.getSeriesNumbering(seriesId)
  if (episodes.find(({ id }) => id === episodeId)?.state === 'downloaded') return
  throw new AnimesFhdError('o Sonarr terminou a importação, mas o episódio continua sem arquivo')
}

/**
 * Removes what a process that died midway left; nothing is running when it is called, at boot.
 * @example await clearLeftovers('/downloads/animesfhd')
 */
export async function clearLeftovers(downloadDir: string): Promise<void> {
  const names = await readdir(downloadDir).catch((error: unknown) => {
    if (isErrorCode(error, 'ENOENT')) return []
    throw error
  })
  await Promise.all(names.filter((name) => name.startsWith(JOB_PREFIX)).map((name) => removeFolder(join(downloadDir, name))))
}
