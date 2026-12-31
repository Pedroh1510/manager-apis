import type { Request, Response, Router } from 'express'
import type { AnimeIdSource } from '../anime/animeIdList.js'
import { countOutcome } from '../telemetry/business.js'
import { markAnimation } from './seriesLookup.js'
import type { SonarrGateway } from './sonarrGateway.js'
import { parseAddSeriesBody, parseEpisodeIdsBody, parseLookupTerm, parseMissingName, parseMissingPage } from './sonarrLibraryInput.js'

type Run = (req: Request, res: Response, send: () => Promise<void>) => Promise<void>

/**
 * Adding series and the missing-episodes screen (PR 3b); same error mapping as the other routes.
 * @example registerSonarrLibraryRoutes(router, gateway, run, animeIds)
 */
export function registerSonarrLibraryRoutes(router: Router, gateway: SonarrGateway, run: Run, animeIds: AnimeIdSource): void {
  router.get('/lookup', (req, res) => run(req, res, async () => {
    const [results, ids] = await Promise.all([gateway.lookupSeries(parseLookupTerm(req.query.term)), animeIds.read()])
    res.json(markAnimation(results, ids))
  }))
  router.get('/add-options', (req, res) => run(req, res, async () => void res.json(await gateway.readAddOptions())))
  router.post('/series', (req, res) => run(req, res, async () => {
    const input = parseAddSeriesBody(req.body)
    const id = await countOutcome('apis.series.added', 'sonarr', () => gateway.addSeries(input))
    res.status(201).json({ id })
  }))
  router.get('/missing', (req, res) => run(req, res, async () => {
    res.json(await gateway.listMissing(parseMissingPage(req.query.page), parseMissingName(req.query.nome)))
  }))
  router.post('/episodes/search', (req, res) => run(req, res, async () => {
    const episodeIds = parseEpisodeIdsBody(req.body)
    await countOutcome('apis.searches.requested', 'sonarr', () => gateway.searchEpisodes(episodeIds))
    res.status(202).end()
  }))
  router.post('/missing/search', (req, res) => run(req, res, async () => {
    await countOutcome('apis.searches.requested', 'sonarr', () => gateway.searchAllMissing())
    res.status(202).end()
  }))
}
