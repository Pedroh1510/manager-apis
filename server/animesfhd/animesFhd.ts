import type { AnimesFhdConfig } from '../config.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { ADDON_URL, AddonCatalog, type AnimesFhdCatalog } from './animesFhdCatalog.js'
import { DownloadQueue } from './downloadQueue.js'
import { ANIMESFHD, FENIXFLIX, type DubbedSourceId } from './dubbedSources.js'
import { importEpisode } from './episodeImport.js'
import { FENIXFLIX_ADDON_URL, FenixFlixAddon } from './fenixFlixCatalog.js'
import { PUBLIC_HTTPS, type DestinationPolicy } from './honestHttp.js'
import { FileSeriesLinks, type SeriesLinks } from './seriesLinks.js'
import { SiteClient } from './siteClient.js'
import { SiteLimits } from './siteLimits.js'
import type { VideoLimits } from './videoDownload.js'

/** The "Fonte dublada" as the routes need it, FenixFlix and AnimesFHD in one queue; one per process, since the queue is in memory. */
export interface AnimesFhd {
  /** Of AnimesFHD, for its link. */
  catalog: AnimesFhdCatalog
  links: SeriesLinks
  queue: DownloadQueue
  /** Each source has its own. */
  limits: Record<DubbedSourceId, SiteLimits>
}

export interface AnimesFhdOptions {
  config: AnimesFhdConfig
  /** Where the links and the limits stay between restarts. */
  dataDir: string
  sonarr: SonarrGateway
  logger: JsonLogger
  /** Only the tests change the addresses and the policy: none comes from the environment. */
  addonUrl?: string
  fenixFlixUrl?: string
  policy?: DestinationPolicy
  /** Only the tests change it. */
  gapMs?: number
  /** Only the tests change it. */
  videoLimits?: VideoLimits
}

/** @example await createAnimesFhd({ config: config.animesFhd, dataDir: '/app/data', sonarr, logger }) */
export async function createAnimesFhd({ config, dataDir, sonarr, logger, addonUrl = ADDON_URL, fenixFlixUrl = FENIXFLIX_ADDON_URL, policy = PUBLIC_HTTPS, gapMs, videoLimits }: AnimesFhdOptions): Promise<AnimesFhd> {
  const [fenixflix, animesfhd] = await Promise.all([SiteLimits.open(FENIXFLIX, dataDir, { logger }), SiteLimits.open(ANIMESFHD, dataDir, { logger })])
  const limits = { fenixflix, animesfhd }
  const [fenixFlixSite, animesFhdSite] = [new SiteClient(policy, fenixflix), new SiteClient(policy, animesfhd)]
  const catalog = new AddonCatalog(addonUrl, animesFhdSite)
  const links = new FileSeriesLinks(dataDir)
  const deps = {
    fenixFlix: { catalog: new FenixFlixAddon(fenixFlixUrl, fenixFlixSite), site: fenixFlixSite },
    animesFhd: { catalog, links, site: animesFhdSite, accessToken: config.accessToken },
    sonarr, downloadDir: config.downloadDir, limits: videoLimits,
  }
  const queue = new DownloadQueue({ run: (job, signal, onStage) => importEpisode(deps, job, signal, onStage), logger, limits, gapMs })
  return { catalog, links, queue, limits }
}
