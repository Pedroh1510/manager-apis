import type { Request, Response, Router } from 'express'
import { countOutcome } from '../telemetry/business.js'
import { grabForTranslation } from '../translatedEpisodes/markedGrab.js'
import type { TranslatedEpisodes } from '../translatedEpisodes/translatedEpisodes.js'
import type { SonarrGateway } from './sonarrGateway.js'
import {
  parseEpisodeId,
  parseEpisodesMonitorBody,
  parseGrabBody,
  parseKeepMonitored,
  parseMonitoredBody,
  parseReleaseQuery,
  parseSeasonNumber,
  parseSeriesId,
} from './sonarrInput.js'

type Run = (req: Request, res: Response, send: () => Promise<void>) => Promise<void>

/**
 * Writes and interactive search on top of the read routes; same 400/404/502 mapping.
 * `translatedEpisodes` is null when nothing would translate a marked episode.
 * @example registerSonarrActionRoutes(router, gateway, run, translatedEpisodes)
 */
export function registerSonarrActionRoutes(router: Router, gateway: SonarrGateway, run: Run, translatedEpisodes: TranslatedEpisodes | null): void {
  router.put('/episodes/monitor', (req, res) => run(req, res, async () => {
    const { episodeIds, monitored } = parseEpisodesMonitorBody(req.body)
    await gateway.setEpisodesMonitored(episodeIds, monitored)
    res.status(204).end()
  }))
  router.put('/series/:id/seasons/:seasonNumber/monitor', (req, res) => run(req, res, async () => {
    const [seriesId, seasonNumber] = [parseSeriesId(req.params.id), parseSeasonNumber(req.params.seasonNumber)]
    await gateway.setSeasonMonitored(seriesId, seasonNumber, parseMonitoredBody(req.body))
    res.status(204).end()
  }))
  router.post('/episodes/:episodeId/search', (req, res) => run(req, res, async () => {
    const episodeId = parseEpisodeId(req.params.episodeId)
    await countOutcome('apis.searches.requested', 'sonarr', () => gateway.searchEpisode(episodeId))
    res.status(202).end()
  }))
  router.post('/series/:id/seasons/:seasonNumber/search', (req, res) => run(req, res, async () => {
    const [seriesId, seasonNumber] = [parseSeriesId(req.params.id), parseSeasonNumber(req.params.seasonNumber)]
    await countOutcome('apis.searches.requested', 'sonarr', () => gateway.searchSeason(seriesId, seasonNumber))
    res.status(202).end()
  }))
  router.get('/releases', (req, res) => run(req, res, async () => {
    res.json(await gateway.listReleases(parseReleaseQuery(req.query as Record<string, unknown>)))
  }))
  router.post('/releases', (req, res) => run(req, res, async () => {
    const { guid, indexerId, translate } = parseGrabBody(req.body)
    const grab = () => countOutcome('apis.releases.grabbed', 'sonarr', () => gateway.grabRelease(guid, indexerId))
    await (translate ? grabForTranslation({ sonarr: gateway, translatedEpisodes }, translate, grab) : grab())
    res.status(204).end()
  }))
  router.delete('/episodes/:episodeId/file', (req, res) => run(req, res, async () => {
    await gateway.deleteEpisodeFile(parseEpisodeId(req.params.episodeId), parseKeepMonitored(req.query.keepMonitored))
    res.status(204).end()
  }))
  router.delete('/series/:id/seasons/:seasonNumber/files', (req, res) => run(req, res, async () => {
    const [seriesId, seasonNumber] = [parseSeriesId(req.params.id), parseSeasonNumber(req.params.seasonNumber)]
    await gateway.deleteSeasonFiles(seriesId, seasonNumber, parseKeepMonitored(req.query.keepMonitored))
    res.status(204).end()
  }))
  router.delete('/series/:id', (req, res) => run(req, res, async () => {
    await gateway.deleteSeries(parseSeriesId(req.params.id))
    res.status(204).end()
  }))
}
