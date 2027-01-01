import { Router, type Request, type Response } from 'express'
import type { SeriesFilesGateway } from '../extractedSubtitles/seriesFilesGateway.js'
import { LingarrGatewayError } from '../lingarr/lingarrGateway.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { parseEpisodeId, parseSeriesId } from '../sonarr/sonarrInput.js'
import { respondSonarr } from '../sonarr/sonarrRespond.js'
import { EpisodeNotTranslatableError, readSeriesSubtitles, translateEpisode, type SeriesSubtitlesDeps } from './seriesSubtitles.js'

const SONARR_NOT_CONFIGURED = 'Sonarr não configurado (SONARR_URL ausente)'

export interface EpisodeSubtitleRoutesDeps extends Omit<SeriesSubtitlesDeps, 'sonarr' | 'library'> {
  /** Both null when SONARR_URL is absent. */
  sonarr: SonarrGateway | null
  library: SeriesFilesGateway | null
}

/**
 * `/api/episode-subtitles/series/:id`: GET reads the subtitles of every episode, POST `/episodes/:episodeId/translate` asks for one.
 * 409 when the episode cannot be translated, 502 when Sonarr fails or when Lingarr refuses the request.
 * @example app.use('/api/episode-subtitles', createEpisodeSubtitleRoutes({ sonarr, library, folder, lingarr, logger }))
 */
export function createEpisodeSubtitleRoutes({ sonarr, library, folder, lingarr, logger }: EpisodeSubtitleRoutesDeps): Router {
  const router = Router()
  if (!sonarr || !library) {
    router.use((_req, res) => void res.status(503).json({ error: SONARR_NOT_CONFIGURED }))
    return router
  }
  const deps = { sonarr, library, folder, lingarr, logger }
  router.get('/series/:id', (req, res) => respondSonarr(req, res, logger, async () => {
    res.json(await readSeriesSubtitles(deps, parseSeriesId(req.params.id)))
  }))
  router.post('/series/:id/episodes/:episodeId/translate', (req, res) => respondSonarr(req, res, logger, () => respondTranslate(req, res, logger, async () => {
    await translateEpisode(deps, parseSeriesId(req.params.id), parseEpisodeId(req.params.episodeId))
    res.status(202).end()
  })))
  return router
}

/** Maps the errors only this route has; everything else goes on to respondSonarr. */
async function respondTranslate(req: Request, res: Response, logger: JsonLogger, send: () => Promise<void>): Promise<void> {
  try {
    await send()
  } catch (error: unknown) {
    if (error instanceof EpisodeNotTranslatableError) return void res.status(409).json({ error: error.message })
    if (!(error instanceof LingarrGatewayError)) throw error
    logger.error('lingarr request failed', { path: req.originalUrl, reason: error.message })
    res.status(502).json({ error: error.message })
  }
}
