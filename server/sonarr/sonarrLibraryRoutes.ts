import type { Request, Response, Router } from 'express'
import type { AnimeIdSource } from '../anime/animeIdList.js'
import { addSeriesWithMode } from '../languageMode/addSeriesWithMode.js'
import { toLanguageProfiles } from '../languageMode/languageMode.js'
import type { LanguageModeDeps } from '../languageMode/seriesLanguageMode.js'
import { countOutcome } from '../telemetry/business.js'
import { markAnimation } from './seriesLookup.js'
import { parseAddSeriesBody, parseEpisodeIdsBody, parseLookupTerm, parseMissingName, parseMissingPage } from './sonarrLibraryInput.js'

export interface SonarrLibraryDeps extends LanguageModeDeps {
  animeIds: AnimeIdSource
}

type Run = (req: Request, res: Response, send: () => Promise<void>) => Promise<void>

/**
 * Adding series and the missing-episodes screen (PR 3b); same error mapping as the other routes.
 * @example registerSonarrLibraryRoutes(router, { sonarr, lingarr, logger, animeIds }, run)
 */
export function registerSonarrLibraryRoutes(router: Router, deps: SonarrLibraryDeps, run: Run): void {
  const { sonarr: gateway, animeIds } = deps
  router.get('/lookup', (req, res) => run(req, res, async () => {
    const [results, ids] = await Promise.all([gateway.lookupSeries(parseLookupTerm(req.query.term)), animeIds.read()])
    res.json(markAnimation(results, ids))
  }))
  router.get('/add-options', (req, res) => run(req, res, async () => {
    const { qualityProfiles, rootFolders } = await gateway.readAddOptions()
    res.json({ languageProfiles: toLanguageProfiles(qualityProfiles), rootFolders })
  }))
  router.post('/series', (req, res) => run(req, res, async () => {
    const choices = parseAddSeriesBody(req.body)
    res.status(201).json(await countOutcome('apis.series.added', 'sonarr', () => addSeriesWithMode(deps, choices)))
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
