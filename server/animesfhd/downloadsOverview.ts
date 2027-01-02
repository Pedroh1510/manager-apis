import type { DownloadQueue, EpisodeDownloadStatus } from './downloadQueue.js'
import type { EpisodeName, SeriesNames } from './seriesNames.js'
import { MAX_DAILY_DOWNLOADS, type DailyUse, type SiteBlock, type SiteLimits } from './siteLimits.js'

/** Whether AnimesFHD may be asked now; `until` (ISO date) and `reason` are null when it may. */
export interface SiteState {
  state: 'normal' | 'paused' | 'dailyLimit'
  until: string | null
  reason: string | null
}

/** `GET /api/animesfhd/downloads`; a name is null when Sonarr does not give it. */
export interface DownloadsOverview {
  site: SiteState
  daily: DailyUse
  items: (EpisodeDownloadStatus & { seriesId: number; seriesTitle: string | null; episode: EpisodeName | null })[]
  stoppedSeries: { seriesId: number; seriesTitle: string | null; reason: string; remaining: number }[]
}

function toSiteState(block: SiteBlock | null): SiteState {
  if (!block) return { state: 'normal', until: null, reason: null }
  const { until } = block
  if (block.reason === 'dailyLimit') return { state: 'dailyLimit', until, reason: `teto de ${MAX_DAILY_DOWNLOADS} vídeos por dia` }
  return { state: 'paused', until, reason: block.blocksSearch ? 'o site recusou uma consulta; a busca também espera' : 'o site recusou um vídeo' }
}

/**
 * The queue of the whole server and the limits of the site, from memory: it never asks AnimesFHD.
 * @example res.json(await readDownloadsOverview({ queue, limits, names }))
 */
export async function readDownloadsOverview({ queue, limits, names }: { queue: DownloadQueue; limits: SiteLimits; names: SeriesNames }): Promise<DownloadsOverview> {
  const { items, stoppedSeries } = queue.readAll()
  const seriesIds = [...new Set([...items, ...stoppedSeries].map(({ seriesId }) => seriesId))]
  const bySeries = new Map(await Promise.all(seriesIds.map(async (id) => [id, await names.read(id)] as const)))
  const titleOf = (seriesId: number) => bySeries.get(seriesId)?.title ?? null
  return {
    site: toSiteState(limits.readBlock()),
    daily: limits.readDaily(),
    items: items.map((item) => ({ ...item, seriesTitle: titleOf(item.seriesId), episode: bySeries.get(item.seriesId)?.episodes.get(item.episodeId) ?? null })),
    stoppedSeries: stoppedSeries.map((stopped) => ({ ...stopped, seriesTitle: titleOf(stopped.seriesId) })),
  }
}
