import { Router, type Request, type Response } from 'express'
import { listTranslatedModeSeries } from '../languageMode/translatedSeries.js'
import { LingarrGatewayError, type LingarrGateway } from '../lingarr/lingarrGateway.js'
import { TranslationNotFoundError, TranslationStateError, type TranslationRequest } from '../lingarr/translationRequests.js'
import type { JsonLogger } from '../logger.js'
import type { HandledImport, HandledImports } from '../nothingToTranslate/handledImports.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { InvalidInputError, isPositiveInteger } from '../sonarr/sonarrInput.js'
import { respondSonarr } from '../sonarr/sonarrRespond.js'
import { EpisodeSeriesIndex } from './episodeSeriesIndex.js'
import { buildTranslationQueue, seriesTranslationStates, type SeriesTranslationState } from './translationQueue.js'
import { TRANSLATOR_MODEL, type Translator } from './translator.js'

export interface TranslationRoutesDeps {
  /** null when LINGARR_URL is absent. */
  lingarr: LingarrGateway | null
  /** null when SONARR_URL is absent: no series has a language mode, so none has a badge. */
  sonarr: SonarrGateway | null
  /** null when TRADUTOR_URL is absent. */
  translator: Translator | null
  handledImports: HandledImports
  logger: JsonLogger
}

const NOT_CONFIGURED = 'Lingarr não configurado (LINGARR_URL ausente)'
const TRANSLATOR_OFF = { state: 'not_configured', model: TRANSLATOR_MODEL, hasModel: false, reason: null }

/**
 * `/api/translations`: the queue, `/series` badges, `/translator` status, `/nothing-to-translate`, and retry or cancel by Lingarr request id.
 * 503 without Lingarr, 404 unknown id, 409 when the request moved on, 502 when Lingarr or Sonarr fails.
 * @example app.use('/api/translations', createTranslationRoutes({ lingarr, sonarr, translator, handledImports, logger }))
 */
export function createTranslationRoutes({ lingarr, sonarr, translator, handledImports, logger }: TranslationRoutesDeps): Router {
  const router = Router()
  if (!lingarr) {
    router.use((_req, res) => void res.status(503).json({ error: NOT_CONFIGURED }))
    return router
  }
  const index = new EpisodeSeriesIndex(() => lingarr.listEpisodeSeries(), logger)
  const readRequests = async () => {
    const requests = await lingarr.listTranslations()
    return { requests, seriesIds: await index.seriesOf(episodeIdsOf(requests)) }
  }
  const run = (req: Request, res: Response, send: () => Promise<void>) =>
    respondSonarr(req, res, logger, () => respondTranslations(req, res, logger, send))

  router.get('/', (req, res) => run(req, res, async () => {
    const { requests, seriesIds } = await readRequests()
    const translatedLines = await countRunningLines(lingarr, requests, logger)
    res.json(buildTranslationQueue(requests, seriesIds, translatedLines, new Date()))
  }))
  router.get('/series', (req, res) => run(req, res, async () => {
    const readStates = async (gateway: SonarrGateway): Promise<SeriesTranslationState[]> => {
      const [{ requests, seriesIds }, translatedModeIds] = await Promise.all([readRequests(), listTranslatedModeSeries(gateway)])
      return seriesTranslationStates(requests, seriesIds, translatedModeIds)
    }
    res.json(sonarr ? await readStates(sonarr) : [])
  }))
  router.get('/translator', (req, res) => run(req, res, async () => {
    res.json(translator ? await translator.readStatus() : TRANSLATOR_OFF)
  }))
  router.get('/nothing-to-translate', async (_req, res) => {
    try {
      res.json((await handledImports.read()).map(toNothingToTranslate))
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      logger.error('nothing to translate read failed', { reason })
      res.status(500).json({ error: reason })
    }
  })
  router.post('/:id/retry', (req, res) => run(req, res, async () => {
    await lingarr.retryTranslation(parseTranslationId(req.params.id))
    res.status(202).end()
  }))
  router.post('/:id/cancel', (req, res) => run(req, res, async () => {
    await lingarr.cancelTranslation(parseTranslationId(req.params.id))
    res.status(202).end()
  }))
  return router
}

/** Leaves out what only the check needs to go on. */
const toNothingToTranslate = ({ fileId, seriesId, title, release, action, reason, checkedAt }: HandledImport) =>
  ({ id: fileId, seriesId, title, release, action, reason, checkedAt })

const episodeIdsOf = (requests: TranslationRequest[]) => requests.flatMap(({ episodeId }) => (episodeId === null ? [] : [episodeId]))

/** The count is a detail of the running card, so a failure leaves it out instead of failing the queue. */
async function countRunningLines(lingarr: LingarrGateway, requests: TranslationRequest[], logger: JsonLogger): Promise<Map<number, number>> {
  const running = requests.filter(({ status }) => status === 'translating')
  const counts = await Promise.all(running.map(async ({ id }): Promise<[number, number][]> => {
    try {
      return [[id, await lingarr.countTranslatedLines(id)]]
    } catch (error: unknown) {
      if (!(error instanceof LingarrGatewayError || error instanceof TranslationNotFoundError)) throw error
      logger.error('lingarr line count failed', { translationId: id, reason: error.message })
      return []
    }
  }))
  return new Map(counts.flat())
}

function parseTranslationId(raw: string): number {
  const id = Number(raw)
  if (isPositiveInteger(id)) return id
  throw new InvalidInputError(`id de tradução inválido: "${raw}", esperado inteiro positivo`)
}

/** Maps the Lingarr errors; everything else goes on to respondSonarr. */
async function respondTranslations(req: Request, res: Response, logger: JsonLogger, send: () => Promise<void>): Promise<void> {
  try {
    await send()
  } catch (error: unknown) {
    if (error instanceof TranslationNotFoundError) return void res.status(404).json({ error: error.message })
    if (error instanceof TranslationStateError) return void res.status(409).json({ error: error.message })
    if (!(error instanceof LingarrGatewayError)) throw error
    logger.error('lingarr request failed', { path: req.originalUrl, reason: error.message })
    res.status(502).json({ error: error.message })
  }
}
