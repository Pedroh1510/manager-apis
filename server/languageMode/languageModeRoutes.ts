import { Router, type Request, type Response } from 'express'
import type { LingarrGateway } from '../lingarr/lingarrGateway.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { invalidBody, parseSeriesId } from '../sonarr/sonarrInput.js'
import { respondSonarr } from '../sonarr/sonarrRespond.js'
import { LANGUAGE_MODES, ProfileWithoutModeError, type LanguageMode } from './languageMode.js'
import { forgetPendingMark, type PendingMarks } from './pendingMarks.js'
import { LanguageModeHalfSavedError, changeLanguageMode, readLanguageMode, type SeriesLanguageMode } from './seriesLanguageMode.js'

const SONARR_NOT_CONFIGURED = 'Sonarr não configurado (SONARR_URL ausente)'

export interface LanguageModeRouteDeps {
  /** null when SONARR_URL is absent. */
  sonarr: SonarrGateway | null
  lingarr: LingarrGateway | null
  /** The marks still to be retried; null when no round runs in this server. */
  pendingMarks: PendingMarks | null
  logger: JsonLogger
}

/**
 * `/api/language-mode/series/:id` by Sonarr id: GET reads the mode, PUT `{ mode }` changes it. Lingarr is optional.
 * 409 when a needed profile is missing, 502 when Sonarr fails or when only Lingarr was left behind.
 * @example app.use('/api/language-mode', createLanguageModeRoutes({ sonarr, lingarr, pendingMarks, logger }))
 */
export function createLanguageModeRoutes({ sonarr, lingarr, pendingMarks, logger }: LanguageModeRouteDeps): Router {
  const router = Router()
  if (!sonarr) {
    router.use((_req, res) => void res.status(503).json({ error: SONARR_NOT_CONFIGURED }))
    return router
  }
  const deps = { sonarr, lingarr, logger }
  const run = (req: Request, res: Response, load: () => Promise<SeriesLanguageMode>) =>
    respondSonarr(req, res, logger, () => respondLanguageMode(req, res, logger, load))
  router.get('/series/:id', (req, res) => run(req, res, async () => readLanguageMode(deps, parseSeriesId(req.params.id))))
  router.put('/series/:id', (req, res) => run(req, res, async () => {
    const seriesId = parseSeriesId(req.params.id)
    const saved = await changeLanguageMode(deps, seriesId, parseModeBody(req.body))
    // The choice made here is the one that counts, even if the user unmarks the series in Lingarr afterwards.
    await forgetPendingMark(pendingMarks, seriesId, logger)
    return saved
  }))
  return router
}

function parseModeBody(body: unknown): LanguageMode {
  const received = (body as { mode?: unknown } | undefined)?.mode
  const mode = LANGUAGE_MODES.find((item) => item === received)
  if (!mode) throw invalidBody(`esperado { mode: ${LANGUAGE_MODES.join('|')} }`, body)
  return mode
}

/** Maps the errors only this route has; everything else goes on to respondSonarr. */
async function respondLanguageMode(req: Request, res: Response, logger: JsonLogger, load: () => Promise<SeriesLanguageMode>): Promise<void> {
  try {
    res.json(await load())
  } catch (error: unknown) {
    if (error instanceof ProfileWithoutModeError) return void res.status(409).json({ error: error.message })
    if (!(error instanceof LanguageModeHalfSavedError)) throw error
    logger.error('language mode half saved', { path: req.originalUrl, reason: error.message })
    res.status(502).json({ error: error.message })
  }
}
