import { existsSync } from 'node:fs'
import type { Server } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createApp } from './app.js'
import { parseServerConfig, type ServerEnv } from './config.js'
import { DailyAnimeIdList } from './anime/animeIdList.js'
import { GraphqlAniListGateway } from './anime/anilistGateway.js'
import { CachedSeasonGateway } from './anime/cachedSeasonGateway.js'
import { createAnimesFhd } from './animesfhd/animesFhd.js'
import { clearLeftovers } from './animesfhd/episodeImport.js'
import { cleanExtractedSubtitles } from './extractedSubtitles/extractedSubtitleRound.js'
import { FetchSeriesFilesGateway } from './extractedSubtitles/seriesFilesGateway.js'
import { FsSubtitleFiles } from './extractedSubtitles/subtitleFiles.js'
import { markPendingSeries } from './languageMode/pendingMarkRound.js'
import { FilePendingMarks } from './languageMode/pendingMarks.js'
import { FetchLingarrGateway } from './lingarr/lingarrGateway.js'
import { createJsonLogger, type JsonLogger, type LineWriter } from './logger.js'
import { FetchBlockedChaptersGateway } from './mangas/blockedChaptersGateway.js'
import { FileHandledImports } from './nothingToTranslate/handledImports.js'
import { FetchImportedFilesGateway } from './nothingToTranslate/importedFilesGateway.js'
import { NothingToTranslateCheck, type NothingToTranslateDeps } from './nothingToTranslate/nothingToTranslateCheck.js'
import { FileIgnoredPendencies } from './pendencies/ignoredPendencies.js'
import { CtrlQbittorrentGateway } from './qbittorrent/qbittorrentGateway.js'
import { repeatEvery } from './repeatEvery.js'
import { FetchSonarrGateway } from './sonarr/sonarrGateway.js'
import { FetchTdarrGateway } from './tdarr/tdarrGateway.js'
import { translateMarkedEpisodes } from './translatedEpisodes/translatedEpisodeRound.js'
import { FileTranslatedEpisodes } from './translatedEpisodes/translatedEpisodes.js'
import { OllamaTranslator } from './translations/translator.js'
import { FsUploadStore } from './uploads/uploadStore.js'

export interface RunningServer {
  /** The listening HTTP server, exposed for its timeouts. */
  server: Server
  close(): Promise<void>
}

/** Uploads of a few GB over the internet outlast Node's 5 min default (decision U4). */
export const REQUEST_TIMEOUT_MS = 2 * 60 * 60 * 1000

export const CHECK_INTERVAL_MS = 30 * 60 * 1000
/** Right after a server reboot Sonarr may still be starting. */
export const FIRST_CHECK_DELAY_MS = 60 * 1000

// dist-server/index.js and server/index.ts both sit one level below the Vite output.
const STATIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')

/**
 * Validates env (throws on malformed values), wires the gateway and listens.
 * @example await startServer(process.env)
 */
export async function startServer(env: ServerEnv, write?: LineWriter, { firstCheckDelayMs = FIRST_CHECK_DELAY_MS } = {}): Promise<RunningServer> {
  const config = parseServerConfig(env)
  const logger = createJsonLogger(write)
  const qbittorrent = config.qbittorrent ? new CtrlQbittorrentGateway(config.qbittorrent) : null
  const sonarr = config.sonarr ? new FetchSonarrGateway(config.sonarr) : null
  const seriesFiles = config.sonarr ? new FetchSeriesFilesGateway(config.sonarr) : null
  const seriesFolder = config.sonarrSeriesDir ? new FsSubtitleFiles(config.sonarrSeriesDir) : null
  const uploads = config.sonarrUpload ? new FsUploadStore(config.sonarrUpload.dir) : null
  const tdarr = config.tdarr ? new FetchTdarrGateway(config.tdarr) : null
  // One gateway, so one rate limiter and one cache for the whole process (doors 2 and 3).
  const animeSeasons = new CachedSeasonGateway(new GraphqlAniListGateway(config.anilist))
  const animeIds = new DailyAnimeIdList(config.animeList, logger)
  const lingarr = config.lingarr ? new FetchLingarrGateway(config.lingarr) : null
  const translator = config.translator ? new OllamaTranslator(config.translator) : null
  const importedFiles = config.sonarr ? new FetchImportedFilesGateway(config.sonarr) : null
  const blockedChapters = config.mangas ? new FetchBlockedChaptersGateway(config.mangas) : null
  const ignoredPendencies = new FileIgnoredPendencies(config.nothingToTranslate.dataDir, logger)
  const handledImports = new FileHandledImports(config.nothingToTranslate.dataDir)
  // Only the round asks Lingarr for them, and it reads the subtitles in the series folder.
  const translatedEpisodes = lingarr && seriesFolder && config.nothingToTranslate.isCheckOn ? new FileTranslatedEpisodes(config.nothingToTranslate.dataDir) : null
  // Only the round retries them, so without it nothing is recorded or promised.
  const pendingMarks = lingarr && config.nothingToTranslate.isCheckOn ? new FilePendingMarks(config.nothingToTranslate.dataDir) : null
  const animesFhd = config.animesFhd && sonarr ? await createAnimesFhd({ config: config.animesFhd, dataDir: config.nothingToTranslate.dataDir, sonarr, logger }) : null
  if (config.animesFhd) await clearAnimesFhdLeftovers(config.animesFhd.downloadDir, logger)
  const app = createApp({ staticDir: STATIC_DIR, qbittorrent, sonarr, seriesFiles, seriesFolder, uploads, tdarr, animeSeasons, animeIds, lingarr, translator, handledImports, importedFiles, blockedChapters, ignoredPendencies, pendingMarks, translatedEpisodes, animesFhd, logger })
  const server: Server = await new Promise((resolve) => {
    const listening = app.listen(config.port, () => resolve(listening))
  })
  server.requestTimeout = REQUEST_TIMEOUT_MS
  const integrations = { qbittorrent: qbittorrent !== null, sonarr: sonarr !== null, sonarrUpload: uploads !== null, tdarr: tdarr !== null, anilist: true, lingarr: lingarr !== null, translator: translator !== null, sonarrSeries: config.sonarrSeriesDir !== null, mangas: blockedChapters !== null, animesFhd: animesFhd !== null }
  logger.info('server started', { port: config.port, integrations })
  const markPending = async () => {
    if (sonarr && lingarr && pendingMarks) await markPendingSeries({ sonarr, lingarr, pending: pendingMarks, logger })
  }
  const translateMarked = async () => {
    if (sonarr && lingarr && seriesFiles && translatedEpisodes) await translateMarkedEpisodes({ sonarr, library: seriesFiles, folder: seriesFolder, lingarr, episodes: translatedEpisodes, logger })
  }
  const cleanSubtitles = async () => {
    if (!sonarr || !seriesFiles || !seriesFolder) return
    await cleanExtractedSubtitles({ sonarr, library: seriesFiles, files: seriesFolder, logger })
  }
  const stopRounds = sonarr && importedFiles && config.nothingToTranslate.isCheckOn
    ? startRounds({ sonarr, files: importedFiles, handled: handledImports, logger }, [markPending, translateMarked, cleanSubtitles], firstCheckDelayMs)
    : () => {}
  const close = () => {
    stopRounds()
    return new Promise<void>((resolve) => server.close(() => resolve()))
  }
  return { server, close }
}

/** A folder that cannot be read must not stop the boot: the first download says what is wrong. */
async function clearAnimesFhdLeftovers(downloadDir: string, logger: JsonLogger): Promise<void> {
  try {
    await clearLeftovers(downloadDir)
  } catch (error: unknown) {
    logger.error('animesfhd leftovers not removed', { reason: error instanceof Error ? error.message : String(error) })
  }
}

/** `quickSteps` go first: they take seconds, and the check may search the indexers for minutes. None of them rejects. */
function startRounds(deps: NothingToTranslateDeps, quickSteps: (() => Promise<void>)[], firstDelayMs: number): () => void {
  const check = new NothingToTranslateCheck(deps)
  return repeatEvery(async () => {
    for (const step of quickSteps) await step()
    await check.run()
  }, { firstDelayMs, intervalMs: CHECK_INTERVAL_MS })
}

/**
 * Local dev reads manager-apis/.env.local and .env (tsx does not); the container has neither and uses its runtime env.
 * Variables already set in the environment win over the file.
 * @example loadEnvFileIfPresent('.env')
 */
export function loadEnvFileIfPresent(path: string): boolean {
  if (!existsSync(path)) return false
  process.loadEnvFile(path)
  return true
}

const isEntryPoint = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href
if (isEntryPoint) {
  // .env.local first: loadEnvFile never overrides, so it wins over .env (e.g. a dev Sonarr).
  loadEnvFileIfPresent('.env.local')
  loadEnvFileIfPresent('.env')
  await startServer(process.env)
}
