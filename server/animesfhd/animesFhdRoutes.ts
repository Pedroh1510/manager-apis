import { Router, type Request, type Response } from 'express'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { parseSeriesId } from '../sonarr/sonarrInput.js'
import { respondSonarr } from '../sonarr/sonarrRespond.js'
import type { AnimesFhd } from './animesFhd.js'
import type { ReadOptions } from './animesFhdCatalog.js'
import { AnimesFhdEntryNotFoundError, AnimesFhdError, describeRequest, SiteBlockedError } from './animesFhdErrors.js'
import { parseDownloadBody, parseEntryId, parseSearchText } from './animesFhdInput.js'
import { readDownloadsOverview } from './downloadsOverview.js'
import { matchEpisodes, type EpisodeMatch } from './episodeMatch.js'
import { SeriesLinksFileError, type SeriesLink } from './seriesLinks.js'
import { SeriesNames } from './seriesNames.js'

const DISABLED = 'AnimesFHD desligado (ANIMESFHD_DOWNLOAD_DIR ausente)'

/** The series has no link, or nothing to download (409). */
class NothingToDownloadError extends Error {}

const ERROR_STATUSES: [new (...args: never[]) => Error, number][] = [
  [AnimesFhdEntryNotFoundError, 404],
  [NothingToDownloadError, 409],
  [SiteBlockedError, 409],
  [SeriesLinksFileError, 500],
  [AnimesFhdError, 502],
]

export interface AnimesFhdRoutesDeps {
  /** null when SONARR_URL is absent. */
  sonarr: SonarrGateway | null
  /** null when ANIMESFHD_DOWNLOAD_DIR is absent. */
  animesFhd: AnimesFhd | null
  logger: JsonLogger
}

const readOptions = (req: Request): ReadOptions => ({ refresh: req.query.refresh === 'true' })

const toLinkAnswer = (link: SeriesLink | null) => ({ link: link && { entryId: link.entryId, name: link.name } })

const toMatchAnswer = ({ number, video, episode }: EpisodeMatch) => ({
  number,
  siteTitle: video.title,
  episode: episode && { id: episode.id, seasonNumber: episode.seasonNumber, episodeNumber: episode.episodeNumber, title: episode.title },
})

/** The monitored missing episodes the site has, in the order of the entry. */
async function missingEpisodeIds({ catalog, links }: AnimesFhd, sonarr: SonarrGateway, seriesId: number): Promise<number[]> {
  const link = await links.find(seriesId)
  if (!link) throw new NothingToDownloadError(`a série ${seriesId} não está ligada ao AnimesFHD`)
  const [entry, numbering] = await Promise.all([catalog.readEntry(link.entryId), sonarr.getSeriesNumbering(seriesId)])
  const ids = matchEpisodes(entry.videos, numbering).flatMap(({ episode }) => (episode?.state === 'missing' && episode.monitored ? [episode.id] : []))
  if (ids.length === 0) throw new NothingToDownloadError(`nenhum episódio faltando e monitorado está no AnimesFHD (${entry.videos.length} episódios em ${entry.name})`)
  return ids
}

/**
 * `/api/animesfhd/*`: the search, the "Série no AnimesFHD" (preview, save, remove) and the download queue, of a series or
 * of the whole server (`GET /downloads`, which never asks the site).
 * `refresh=true` in the search and the preview leaves the copy of the last hours aside. During a pause or after the daily
 * limit, what would ask the site answers 409.
 * A refused download is not an error of these routes: it is the state of the episode in `GET /series/:id/downloads`.
 * @example app.use('/api/animesfhd', createAnimesFhdRoutes({ sonarr, animesFhd, logger }))
 */
export function createAnimesFhdRoutes({ sonarr, animesFhd, logger }: AnimesFhdRoutesDeps): Router {
  const router = Router()
  if (!sonarr || !animesFhd) {
    router.use((_req, res) => void res.status(503).json({ error: DISABLED }))
    return router
  }
  const { catalog, links, queue, limits } = animesFhd
  const names = new SeriesNames(sonarr, logger)
  const run = (req: Request, res: Response, send: () => Promise<void>) => respondSonarr(req, res, logger, () => respondAnimesFhd(req, res, logger, send))
  router.get('/search', (req, res) => run(req, res, async () => void res.json(await catalog.search(parseSearchText(req.query.q), readOptions(req)))))
  router.get('/series/:id/preview', (req, res) => run(req, res, async () => {
    const [seriesId, entryId] = [parseSeriesId(req.params.id), parseEntryId(req.query.entryId)]
    const [entry, numbering] = await Promise.all([catalog.readEntry(entryId, readOptions(req)), sonarr.getSeriesNumbering(seriesId)])
    res.json({ entryId, name: entry.name, isDubbed: entry.isDubbed, matches: matchEpisodes(entry.videos, numbering).map(toMatchAnswer) })
  }))
  router.get('/series/:id/link', (req, res) => run(req, res, async () => void res.json(toLinkAnswer(await links.find(parseSeriesId(req.params.id))))))
  router.put('/series/:id/link', (req, res) => run(req, res, async () => {
    const [seriesId, entryId] = [parseSeriesId(req.params.id), parseEntryId((req.body as { entryId?: unknown } | undefined)?.entryId)]
    const link = { seriesId, entryId, name: (await catalog.readEntry(entryId)).name }
    await links.save(link)
    res.json(toLinkAnswer(link))
  }))
  router.delete('/series/:id/link', (req, res) => run(req, res, async () => {
    const seriesId = parseSeriesId(req.params.id)
    await links.remove(seriesId)
    queue.stop(seriesId)
    res.status(204).end()
  }))
  router.get('/downloads', (req, res) => run(req, res, async () => void res.json(await readDownloadsOverview({ queue, limits, names }))))
  router.get('/series/:id/downloads', (req, res) => run(req, res, async () => void res.json({ ...queue.read(parseSeriesId(req.params.id)), blocked: limits.readBlock() })))
  router.post('/series/:id/downloads', (req, res) => run(req, res, async () => {
    const [seriesId, request] = [parseSeriesId(req.params.id), parseDownloadBody(req.body)]
    limits.assertOpen('video')
    const episodeIds = 'episodeId' in request ? [request.episodeId] : await missingEpisodeIds(animesFhd, sonarr, seriesId)
    queue.enqueue(seriesId, episodeIds)
    res.status(202).json({ queued: episodeIds.length })
  }))
  router.delete('/series/:id/downloads', (req, res) => run(req, res, async () => {
    queue.stop(parseSeriesId(req.params.id))
    res.status(204).end()
  }))
  return router
}

/** Maps the errors only these routes have; everything else goes on to respondSonarr. */
async function respondAnimesFhd(req: Request, res: Response, logger: JsonLogger, send: () => Promise<void>): Promise<void> {
  try {
    await send()
  } catch (error: unknown) {
    const mapped = ERROR_STATUSES.find(([type]) => error instanceof type)
    if (!mapped) throw error
    const message = (error as Error).message
    const request = describeRequest(error)
    if (mapped[1] >= 500 || 'step' in request) logger.error('animesfhd request failed', { path: req.originalUrl.split('?')[0], reason: message, ...request })
    res.status(mapped[1]).json({ error: message })
  }
}
