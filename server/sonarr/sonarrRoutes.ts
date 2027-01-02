import { Router, type Request, type Response } from 'express'
import type { AnimeIdSource } from '../anime/animeIdList.js'
import type { PendingMarks } from '../languageMode/pendingMarks.js'
import type { LingarrGateway } from '../lingarr/lingarrGateway.js'
import type { JsonLogger } from '../logger.js'
import type { TranslatedEpisodes } from '../translatedEpisodes/translatedEpisodes.js'
import { registerSonarrActionRoutes } from './sonarrActionRoutes.js'
import { registerSonarrCalendarRoutes } from './sonarrCalendarRoutes.js'
import { registerSonarrImportRoutes } from './sonarrImportRoutes.js'
import { registerSonarrLibraryRoutes } from './sonarrLibraryRoutes.js'
import type { SonarrGateway } from './sonarrGateway.js'
import { parseSeriesId } from './sonarrInput.js'
import { respondSonarr } from './sonarrRespond.js'

export interface SonarrRouteDeps {
  /** null when SONARR_URL is absent. */
  sonarr: SonarrGateway | null
  /** Only marks the series added in the translated mode; null when LINGARR_URL is absent. */
  lingarr: LingarrGateway | null
  /** null when no round runs in this server. */
  pendingMarks: PendingMarks | null
  /** null without Lingarr, without the series folder or when no round runs in this server. */
  translatedEpisodes: TranslatedEpisodes | null
  /** Only the tests change it. */
  markRetryDelaysMs?: readonly number[]
  animeIds: AnimeIdSource
  /** SONARR_UPLOAD_DIR, or null when uploads are off. */
  uploadDir: string | null
  logger: JsonLogger
}

const NOT_CONFIGURED = 'Sonarr não configurado (SONARR_URL ausente)'
const POSTER_CACHE = 'max-age=86400'

/**
 * `/api/sonarr/*`: 503 when the integration is off, 400/404 for bad input or a missing series,
 * 502 when Sonarr fails. Write routes live in sonarrActionRoutes.ts, sonarrLibraryRoutes.ts and sonarrImportRoutes.ts;
 * the week calendar in sonarrCalendarRoutes.ts.
 * @example app.use('/api/sonarr', createSonarrRoutes({ sonarr, lingarr, pendingMarks, translatedEpisodes, animeIds, uploadDir: '/downloads/manual', logger }))
 */
export function createSonarrRoutes({ sonarr: gateway, lingarr, pendingMarks, translatedEpisodes, markRetryDelaysMs, animeIds, uploadDir, logger }: SonarrRouteDeps): Router {
  const router = Router()
  if (!gateway) {
    router.use((_req, res) => void res.status(503).json({ error: NOT_CONFIGURED }))
    return router
  }
  const run = (req: Request, res: Response, send: () => Promise<void>) => respondSonarr(req, res, logger, send)
  router.get('/status', (req, res) => run(req, res, async () => void res.json(await gateway.readStatus())))
  router.get('/series', (req, res) => run(req, res, async () => void res.json(await gateway.listSeries())))
  router.get('/series/:id', (req, res) => run(req, res, async () => {
    res.json(await gateway.getSeriesDetail(parseSeriesId(req.params.id)))
  }))
  router.get('/series/:id/queue', (req, res) => run(req, res, async () => {
    res.json(await gateway.listSeriesDownloads(parseSeriesId(req.params.id)))
  }))
  router.get('/series/:id/poster', (req, res) => run(req, res, async () => {
    const poster = await gateway.getPoster(parseSeriesId(req.params.id))
    res.set({ 'Content-Type': poster.contentType, 'Cache-Control': POSTER_CACHE }).send(Buffer.from(poster.bytes))
  }))
  registerSonarrActionRoutes(router, gateway, run, translatedEpisodes)
  registerSonarrLibraryRoutes(router, { sonarr: gateway, lingarr, pendingMarks, markRetryDelaysMs, animeIds, logger }, run)
  registerSonarrImportRoutes(router, gateway, run, uploadDir)
  registerSonarrCalendarRoutes(router, gateway, run)
  return router
}
