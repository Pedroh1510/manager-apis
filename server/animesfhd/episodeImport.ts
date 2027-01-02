import { chmod, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { SonarrImportFileNotFoundError, type SonarrGateway } from '../sonarr/sonarrGateway.js'
import { countOutcome } from '../telemetry/business.js'
import { findDubbedVideo, type DubbedSearchDeps, type WantedEpisode } from './dubbedSearch.js'
import type { DubbedSourceId } from './dubbedSources.js'
import { remuxDubbed } from './remux.js'
import { DubbedSiteError } from './siteErrors.js'
import { checkEpisodeVideo } from './videoCheck.js'
import { downloadVideo, type VideoLimits } from './videoDownload.js'

export interface EpisodeImportDeps extends DubbedSearchDeps {
  sonarr: SonarrGateway
  /** ANIMESFHD_DOWNLOAD_DIR: this server and Sonarr see it at the same path. */
  downloadDir: string
  /** Only the tests change it. */
  pollMs?: number
  /** Only the tests change it. */
  limits?: VideoLimits
}

export interface EpisodeJob {
  seriesId: number
  /** Sonarr's episode id */
  episodeId: number
  /** Where to start: AnimesFHD only for a series without an IMDb id. */
  source: DubbedSourceId
}

/** `source` comes only when it changes. */
export type ImportStage = { state: 'downloading'; progress: number; source?: DubbedSourceId } | { state: 'converting' } | { state: 'importing' }

/** Sonarr's own name. */
const DUBBED_LANGUAGE = 'Portuguese (Brazil)'
const JOB_PREFIX = 'job-'
/** Sonarr moves the file out as another user of the same group. */
const SHARED_FOLDER_MODE = 0o775
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000
const CHECK_TIMEOUT_MS = 60 * 1000
const REMUX_TIMEOUT_MS = 10 * 60 * 1000
const IMPORT_TIMEOUT_MS = 10 * 60 * 1000
const POLL_MS = 2000

const isErrorCode = (error: unknown, code: string) => (error as NodeJS.ErrnoException | null)?.code === code

/** Read now: the queue may have waited for hours. */
async function readWanted(sonarr: SonarrGateway, { seriesId, episodeId, source }: EpisodeJob): Promise<WantedEpisode & { runtimeSeconds: number }> {
  const numbering = await sonarr.getSeriesNumbering(seriesId)
  const episode = numbering.episodes.find(({ id }) => id === episodeId)
  if (!episode) throw new DubbedSiteError(`o episódio não existe mais na série (id ${episodeId})`)
  if (episode.state === 'downloaded') throw new DubbedSiteError(`o episódio já tem arquivo (id ${episodeId})`)
  if (!episode.monitored) throw new DubbedSiteError(`o episódio não está monitorado (id ${episodeId})`)
  const { runtimeSeconds } = episode
  if (runtimeSeconds === null) throw new DubbedSiteError('o Sonarr não informa a duração do episódio nem a da série: não dá para conferir o vídeo')
  return { seriesId, numbering, episode, source, runtimeSeconds }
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
    throw new DubbedSiteError(`não consigo escrever em ${downloadDir}: confira o volume e as permissões`, { cause: error })
  }
}

const removeFolder = (folder: string) => rm(folder, { recursive: true, force: true, maxRetries: 3 })

const pad = (value: number) => String(value).padStart(2, '0')
/** Only numbers from Sonarr, never a name from the site. */
const fileNameOf = ({ seasonNumber, episodeNumber }: { seasonNumber: number; episodeNumber: number }, quality: string) =>
  `S${pad(seasonNumber)}E${pad(episodeNumber)}.${quality}.mkv`

async function startImport(sonarr: SonarrGateway, { seriesId, episodeId }: EpisodeJob, folder: string, file: { path: string; quality: string }): Promise<number> {
  const choice = { path: file.path, seriesId, episodeIds: [episodeId], declared: { quality: file.quality, language: DUBBED_LANGUAGE } }
  try {
    return await countOutcome('apis.imports.started', 'sonarr', () => sonarr.startManualImport({ kind: 'folder', folder }, [choice]))
  } catch (error: unknown) {
    if (!(error instanceof SonarrImportFileNotFoundError)) throw error
    throw new DubbedSiteError(`o Sonarr não vê a pasta de download: monte ${dirname(folder)} no mesmo caminho no container dele`)
  }
}

async function waitForImport(sonarr: SonarrGateway, commandId: number, pollMs: number): Promise<void> {
  const deadline = Date.now() + IMPORT_TIMEOUT_MS
  while (Date.now() < deadline) {
    // nosemgrep: own-await-in-loop — waits for one command, one question at a time
    const { state, message } = await sonarr.readCommand(commandId)
    if (state === 'completed') return
    if (state === 'failed') throw new DubbedSiteError(`o Sonarr não importou o arquivo: ${message ?? 'sem motivo'}`)
    // nosemgrep: own-await-in-loop — the pause between two questions
    await sleep(pollMs)
  }
  throw new DubbedSiteError('tempo esgotado esperando o Sonarr importar')
}

/**
 * One episode, from a dubbed source to Sonarr: link, MP4, check of the file, MKV with the audio in Portuguese, manual
 * import with the measured resolution. Its folder is always removed. `signal` stops it until the import starts; from then on Sonarr owns the file.
 * @example await importEpisode(deps, { seriesId: 7, episodeId: 113, source: 'fenixflix' }, signal, (stage) => show(stage))
 */
export async function importEpisode(deps: EpisodeImportDeps, job: EpisodeJob, signal: AbortSignal, onStage: (stage: ImportStage) => void): Promise<void> {
  const { sonarr, downloadDir, pollMs = POLL_MS, limits } = deps
  const wanted = await readWanted(sonarr, job)
  const { url, site, accessToken } = await findDubbedVideo(deps, wanted, signal, (source) => onStage({ state: 'downloading', progress: 0, source }))
  const folder = await createJobFolder(downloadDir)
  try {
    const mp4 = join(folder, 'video.mp4')
    const downloadSignal = AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)])
    await downloadVideo(url, mp4, { signal: downloadSignal, site, accessToken, limits, onProgress: (progress) => onStage({ state: 'downloading', progress }) })
    onStage({ state: 'converting' })
    const quality = await checkEpisodeVideo(mp4, wanted.runtimeSeconds, AbortSignal.any([signal, AbortSignal.timeout(CHECK_TIMEOUT_MS)]))
    const mkv = join(folder, fileNameOf(wanted.episode, quality))
    await remuxDubbed(mp4, mkv, AbortSignal.any([signal, AbortSignal.timeout(REMUX_TIMEOUT_MS)]))
    await rm(mp4)
    signal.throwIfAborted()
    onStage({ state: 'importing' })
    await waitForImport(sonarr, await startImport(sonarr, job, folder, { path: mkv, quality }), pollMs)
  } finally {
    await removeFolder(folder)
  }
  await assertImported(sonarr, job)
}

/** Sonarr ends the command well even when it skipped the file. */
async function assertImported(sonarr: SonarrGateway, { seriesId, episodeId }: EpisodeJob): Promise<void> {
  const { episodes } = await sonarr.getSeriesNumbering(seriesId)
  if (episodes.find(({ id }) => id === episodeId)?.state === 'downloaded') return
  throw new DubbedSiteError('o Sonarr terminou a importação, mas o episódio continua sem arquivo')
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
