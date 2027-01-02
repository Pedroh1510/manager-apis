import type { AnimesFhdConfig } from '../config.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { ADDON_URL, AddonCatalog, type AnimesFhdCatalog } from './animesFhdCatalog.js'
import { DownloadQueue } from './downloadQueue.js'
import { importEpisode } from './episodeImport.js'
import { PUBLIC_HTTPS, type DestinationPolicy } from './honestHttp.js'
import { FileSeriesLinks, type SeriesLinks } from './seriesLinks.js'

/** Everything the AnimesFHD routes need; one per process, since the queue is in memory. */
export interface AnimesFhd {
  catalog: AnimesFhdCatalog
  links: SeriesLinks
  queue: DownloadQueue
}

export interface AnimesFhdOptions {
  config: AnimesFhdConfig
  /** Where the links stay between restarts. */
  dataDir: string
  sonarr: SonarrGateway
  logger: JsonLogger
  /** Only the tests change the address and the policy: neither comes from the environment. */
  addonUrl?: string
  policy?: DestinationPolicy
}

/** @example createAnimesFhd({ config: config.animesFhd, dataDir: '/app/data', sonarr, logger }) */
export function createAnimesFhd({ config, dataDir, sonarr, logger, addonUrl = ADDON_URL, policy = PUBLIC_HTTPS }: AnimesFhdOptions): AnimesFhd {
  const catalog = new AddonCatalog(addonUrl, policy)
  const links = new FileSeriesLinks(dataDir)
  const deps = { catalog, links, sonarr, policy, ...config }
  return { catalog, links, queue: new DownloadQueue((job, signal, onStage) => importEpisode(deps, job, signal, onStage), logger) }
}
