import { Router, type Request, type Response } from 'express'
import type { JsonLogger } from '../logger.js'
import { SonarrGatewayError, type SonarrGateway } from '../sonarr/sonarrGateway.js'
import type { AnimeIdSource } from './animeIdList.js'
import { AnimeSeasonGatewayError, type AnimeSeasonGateway } from './anilistGateway.js'
import { SeasonInputError, parseAnimeType, parseSeasonQuery } from './animeSeasonInput.js'
import type { AnimeSeasonList } from './animeSeasonTypes.js'
import { findSituations, type SituationsById } from './sonarrSituation.js'

export interface AnimeSeasonRouteDeps {
  gateway: AnimeSeasonGateway
  animeIds: AnimeIdSource
  /** null turns the `/sonarr` routes into 503. */
  sonarr: SonarrGateway | null
  logger: JsonLogger
}

const SONARR_NOT_CONFIGURED = 'Sonarr não configurado (SONARR_URL ausente)'

/**
 * `/api/anime/seasons/*`, read-only: 400 on bad input, 502 when the upstream fails. Each list has a
 * `/sonarr` sibling with the library situation, apart from the list because the list is cached for hours.
 * @example app.use('/api/anime', createAnimeSeasonRoutes({ gateway, animeIds, sonarr, logger }))
 */
export function createAnimeSeasonRoutes({ gateway, animeIds, sonarr, logger }: AnimeSeasonRouteDeps): Router {
  const router = Router()
  const readUpcoming = (req: Request) => gateway.readUpcoming(parseAnimeType(req.query.type))
  const readSeason = (req: Request) => {
    const query = parseSeasonQuery(req.params as Record<string, string>, req.query, new Date())
    if (query.kind === 'upcoming') return gateway.readUpcoming(query.type)
    return gateway.readSeason(query.year, query.season, query.type)
  }
  const respondSituations = (req: Request, res: Response, readList: (req: Request) => Promise<AnimeSeasonList>) => {
    if (!sonarr) return void res.status(503).json({ error: SONARR_NOT_CONFIGURED })
    return respondSeason(req, res, logger, () => loadSituations(() => readList(req), animeIds, sonarr))
  }
  router.get('/seasons/upcoming', (req, res) => respondSeason(req, res, logger, () => readUpcoming(req)))
  // Before `/seasons/:year/:season`, which would read "upcoming" as a year.
  router.get('/seasons/upcoming/sonarr', (req, res) => respondSituations(req, res, readUpcoming))
  router.get('/seasons/:year/:season', (req, res) => respondSeason(req, res, logger, () => readSeason(req)))
  router.get('/seasons/:year/:season/sonarr', (req, res) => respondSituations(req, res, readSeason))
  return router
}

/** The list goes first: bad input is refused before asking anything of Sonarr. */
async function loadSituations(readList: () => Promise<AnimeSeasonList>, animeIds: AnimeIdSource, sonarr: SonarrGateway): Promise<{ situations: SituationsById }> {
  const { items } = await readList()
  const [ids, library] = await Promise.all([animeIds.read(), sonarr.listLibrary()])
  return { situations: findSituations(items, ids, library) }
}

async function respondSeason(req: Request, res: Response, logger: JsonLogger, load: () => Promise<unknown>): Promise<void> {
  try {
    res.json(await load())
  } catch (error: unknown) {
    if (error instanceof SeasonInputError) return void res.status(400).json({ error: error.message })
    if (!(error instanceof AnimeSeasonGatewayError || error instanceof SonarrGatewayError)) throw error
    logger.error('anime season request failed', { path: req.originalUrl, reason: error.message })
    res.status(502).json({ error: error.message })
  }
}
