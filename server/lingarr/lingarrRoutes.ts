import { Router, type Request, type Response } from 'express'
import type { JsonLogger } from '../logger.js'
import { SonarrGatewayError, SonarrNotFoundError, type SonarrGateway } from '../sonarr/sonarrGateway.js'
import { InvalidInputError, invalidBody, parseSeriesId } from '../sonarr/sonarrInput.js'
import { LingarrGatewayError, LingarrShowNotFoundError, type LingarrGateway, type SeriesRef } from './lingarrGateway.js'

/** `unavailable`: Lingarr has not synced the series yet, so there is nothing to turn on. */
export type SeriesTranslation = { state: 'on' | 'off' } | { state: 'unavailable'; message: string }

const LINGARR_NOT_CONFIGURED = 'Lingarr não configurado (LINGARR_URL ausente)'
const SONARR_NOT_CONFIGURED = 'Sonarr não configurado (SONARR_URL ausente)'

const ERROR_STATUSES: [new (...args: never[]) => Error, number][] = [
  [InvalidInputError, 400],
  [SonarrNotFoundError, 404],
  [LingarrShowNotFoundError, 409],
]

/**
 * `/api/lingarr/series/:id` by Sonarr id: GET reads the state, PUT `{ enabled }` changes it.
 * 503 when Lingarr or Sonarr is off, 409 when turning on a series Lingarr does not have, 502 when either fails.
 * @example app.use('/api/lingarr', createLingarrRoutes(lingarr, sonarr, logger))
 */
export function createLingarrRoutes(lingarr: LingarrGateway | null, sonarr: SonarrGateway | null, logger: JsonLogger): Router {
  const router = Router()
  if (!lingarr || !sonarr) {
    const error = lingarr ? SONARR_NOT_CONFIGURED : LINGARR_NOT_CONFIGURED
    router.use((_req, res) => void res.status(503).json({ error }))
    return router
  }
  router.get('/series/:id', (req, res) => respondLingarr(req, res, logger, async () => {
    return readTranslation(lingarr, await readSeriesRef(sonarr, req.params.id))
  }))
  router.put('/series/:id', (req, res) => respondLingarr(req, res, logger, async () => {
    const isEnabled = parseEnabledBody(req.body)
    await lingarr.setTranslated(await readSeriesRef(sonarr, req.params.id), isEnabled)
    return toTranslation(isEnabled)
  }))
  return router
}

const toTranslation = (isTranslated: boolean): SeriesTranslation => ({ state: isTranslated ? 'on' : 'off' })

async function readSeriesRef(sonarr: SonarrGateway, rawId: string): Promise<SeriesRef> {
  const { id, title } = await sonarr.getSeriesDetail(parseSeriesId(rawId))
  return { sonarrId: id, title }
}

async function readTranslation(lingarr: LingarrGateway, series: SeriesRef): Promise<SeriesTranslation> {
  try {
    return toTranslation(await lingarr.isTranslated(series))
  } catch (error: unknown) {
    if (!(error instanceof LingarrShowNotFoundError)) throw error
    return { state: 'unavailable', message: error.message }
  }
}

function parseEnabledBody(body: unknown): boolean {
  const enabled = (body as { enabled?: unknown } | undefined)?.enabled
  if (typeof enabled !== 'boolean') throw invalidBody('esperado { enabled: boolean }', body)
  return enabled
}

async function respondLingarr(req: Request, res: Response, logger: JsonLogger, load: () => Promise<SeriesTranslation>): Promise<void> {
  try {
    res.json(await load())
  } catch (error: unknown) {
    const mapped = ERROR_STATUSES.find(([type]) => error instanceof type)
    if (mapped) return void res.status(mapped[1]).json({ error: (error as Error).message })
    if (!(error instanceof LingarrGatewayError || error instanceof SonarrGatewayError)) throw error
    logger.error('lingarr request failed', { path: req.originalUrl, reason: error.message })
    res.status(502).json({ error: error.message })
  }
}
