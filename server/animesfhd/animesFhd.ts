import type { AnimesFhdConfig } from '../config.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { ADDON_URL, AddonCatalog, type AnimesFhdCatalog } from './animesFhdCatalog.js'
import { DownloadQueue } from './downloadQueue.js'
import { importEpisode } from './episodeImport.js'
import { PUBLIC_HTTPS, type DestinationPolicy } from './honestHttp.js'
import { FileSeriesLinks, type SeriesLinks } from './seriesLinks.js'
import { SiteClient } from './siteClient.js'
import { SiteLimits } from './siteLimits.js'

/** Everything the AnimesFHD routes need; one per process, since the queue is in memory. */
export interface AnimesFhd {
  catalog: AnimesFhdCatalog
  links: SeriesLinks
  queue: DownloadQueue
  limits: SiteLimits
}

export interface AnimesFhdOptions {
  config: AnimesFhdConfig
  /** Where the links and the limits stay between restarts. */
  dataDir: string
  sonarr: SonarrGateway
  logger: JsonLogger
  /** Only the tests change the address and the policy: neither comes from the environment. */
  addonUrl?: string
  policy?: DestinationPolicy
  /** Only the tests change it. */
  gapMs?: number
}

/** @example await createAnimesFhd({ config: config.animesFhd, dataDir: '/app/data', sonarr, logger }) */
export async function createAnimesFhd({ config, dataDir, sonarr, logger, addonUrl = ADDON_URL, policy = PUBLIC_HTTPS, gapMs }: AnimesFhdOptions): Promise<AnimesFhd> {
  const limits = await SiteLimits.open(dataDir, { logger })
  const site = new SiteClient(policy, limits)
  const catalog = new AddonCatalog(addonUrl, site)
  const links = new FileSeriesLinks(dataDir)
  const deps = { catalog, links, sonarr, site, ...config }
  const queue = new DownloadQueue({ run: (job, signal, onStage) => importEpisode(deps, job, signal, onStage), logger, limits, gapMs })
  return { catalog, links, queue, limits }
}
