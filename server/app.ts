import express, { type Express, type NextFunction, type Request, type Response } from 'express'
import { join } from 'node:path'
import type { AnimeSeasonGateway } from './anime/anilistGateway.js'
import type { AnimeIdSource } from './anime/animeIdList.js'
import { createAnimeSeasonRoutes } from './anime/animeSeasonRoutes.js'
import type { AnimesFhd } from './animesfhd/animesFhd.js'
import { createAnimesFhdRoutes } from './animesfhd/animesFhdRoutes.js'
import { createEpisodeSubtitleRoutes } from './episodeSubtitles/episodeSubtitleRoutes.js'
import type { SeriesFilesGateway } from './extractedSubtitles/seriesFilesGateway.js'
import type { SeriesFolder } from './extractedSubtitles/subtitleFiles.js'
import { createLanguageModeRoutes } from './languageMode/languageModeRoutes.js'
import type { PendingMarks } from './languageMode/pendingMarks.js'
import type { LingarrGateway } from './lingarr/lingarrGateway.js'
import type { JsonLogger } from './logger.js'
import type { BlockedChaptersGateway } from './mangas/blockedChaptersGateway.js'
import type { HandledImports } from './nothingToTranslate/handledImports.js'
import type { ImportedFilesGateway } from './nothingToTranslate/importedFilesGateway.js'
import type { IgnoredPendencies } from './pendencies/ignoredPendencies.js'
import { createPendencyRoutes } from './pendencies/pendencyRoutes.js'
import type { QbittorrentGateway } from './qbittorrent/qbittorrentGateway.js'
import { createQbittorrentRoutes } from './qbittorrent/qbittorrentRoutes.js'
import type { SonarrGateway } from './sonarr/sonarrGateway.js'
import { createSonarrRoutes } from './sonarr/sonarrRoutes.js'
import type { TdarrGateway } from './tdarr/tdarrGateway.js'
import { createTdarrRoutes } from './tdarr/tdarrRoutes.js'
import type { TranslatedEpisodes } from './translatedEpisodes/translatedEpisodes.js'
import { createTranslationRoutes } from './translations/translationRoutes.js'
import type { Translator } from './translations/translator.js'
import { createUploadRoutes } from './uploads/uploadRoutes.js'
import type { UploadStore } from './uploads/uploadStore.js'

export interface AppDeps {
  /** The `vite build` output served to the browser. */
  staticDir: string
  /** null when QBITTORRENT_URL is absent. */
  qbittorrent: QbittorrentGateway | null
  /** null when SONARR_URL is absent. */
  sonarr: SonarrGateway | null
  /** null when SONARR_URL is absent. */
  seriesFiles: SeriesFilesGateway | null
  /** null when SONARR_SERIES_DIR is absent. */
  seriesFolder: SeriesFolder | null
  /** null when SONARR_UPLOAD_DIR is absent. */
  uploads: UploadStore | null
  /** null when TDARR_URL is absent. */
  tdarr: TdarrGateway | null
  /** Never null: AniList needs no credentials (door 1). */
  animeSeasons: AnimeSeasonGateway
  animeIds: AnimeIdSource
  /** null when LINGARR_URL is absent. */
  lingarr: LingarrGateway | null
  /** null when TRADUTOR_URL is absent. */
  translator: Translator | null
  /** What the check of imported files did. */
  handledImports: HandledImports
  /** null when SONARR_URL is absent. */
  importedFiles: ImportedFilesGateway | null
  /** null when VITE_MANGAS_API_URL is absent. */
  blockedChapters: BlockedChaptersGateway | null
  ignoredPendencies: IgnoredPendencies
  /** Series still to be marked in Lingarr; null when no round runs in this server. */
  pendingMarks: PendingMarks | null
  /** The "Episódios com tradução"; null without Lingarr, without the series folder or when no round runs in this server. */
  translatedEpisodes: TranslatedEpisodes | null
  /** null when ANIMESFHD_DOWNLOAD_DIR is absent. */
  animesFhd: AnimesFhd | null
  /** Only the tests change it. */
  markRetryDelaysMs?: readonly number[]
  logger: JsonLogger
}

/**
 * The SPA and its `/api` on one origin; used by `server/index.ts` and by the tests alike.
 * @example createApp({ staticDir: 'dist', qbittorrent: null, sonarr: null, seriesFiles: null, seriesFolder: null, uploads: null, tdarr: null, animeSeasons, animeIds, lingarr: null, translator: null, handledImports, importedFiles: null, blockedChapters: null, ignoredPendencies, pendingMarks: null, translatedEpisodes: null, animesFhd: null, logger }).listen(3002)
 */
export function createApp(deps: AppDeps): Express {
  const app = express()
  app.get('/api/health', (_req, res) => void res.json({ status: 'ok' }))
  app.get('/api/config', (_req, res) => void res.json({
    qbittorrent: deps.qbittorrent !== null,
    sonarr: deps.sonarr !== null,
    sonarrUpload: deps.uploads !== null,
    tdarr: deps.tdarr !== null,
    anilist: true,
    lingarr: deps.lingarr !== null,
    animesfhd: deps.animesFhd !== null,
  }))
  // Before express.json: an upload body is a raw stream written straight to disk.
  app.use('/api/sonarr/uploads', createUploadRoutes(deps.uploads))
  app.use('/api', express.json())
  app.use('/api', rejectMalformedJson)
  app.use('/api/qbittorrent', createQbittorrentRoutes(deps.qbittorrent, deps.logger))
  app.use('/api/sonarr', createSonarrRoutes({ sonarr: deps.sonarr, lingarr: deps.lingarr, pendingMarks: deps.pendingMarks, translatedEpisodes: deps.translatedEpisodes, markRetryDelaysMs: deps.markRetryDelaysMs, animeIds: deps.animeIds, uploadDir: deps.uploads?.dir ?? null, logger: deps.logger }))
  app.use('/api/tdarr', createTdarrRoutes(deps.tdarr, deps.logger))
  app.use('/api/anime', createAnimeSeasonRoutes({ gateway: deps.animeSeasons, animeIds: deps.animeIds, sonarr: deps.sonarr, logger: deps.logger }))
  app.use('/api/language-mode', createLanguageModeRoutes(deps))
  app.use('/api/episode-subtitles', createEpisodeSubtitleRoutes({ sonarr: deps.sonarr, library: deps.seriesFiles, folder: deps.seriesFolder, lingarr: deps.lingarr, logger: deps.logger }))
  app.use('/api/translations', createTranslationRoutes({ lingarr: deps.lingarr, sonarr: deps.sonarr, translator: deps.translator, handledImports: deps.handledImports, logger: deps.logger }))
  app.use('/api/animesfhd', createAnimesFhdRoutes(deps))
  app.use('/api/pendencies', createPendencyRoutes(deps))
  app.use('/api', (req, res) => {
    const path = req.originalUrl.split('?')[0]
    res.status(404).json({ error: `rota não encontrada: ${req.method} ${path}` })
  })
  app.use(express.static(deps.staticDir))
  // React Router owns every other path, so they all get the same document.
  app.get('/{*spaPath}', (_req, res) => res.sendFile(join(deps.staticDir, 'index.html')))
  return app
}

/** express.json() raises a SyntaxError for a broken body; answer it in the API's own error shape. */
function rejectMalformedJson(error: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (error instanceof SyntaxError && 'body' in error) return void res.status(400).json({ error: 'corpo JSON inválido' })
  next(error)
}
