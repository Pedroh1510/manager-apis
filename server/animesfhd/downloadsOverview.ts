import type { DownloadQueue, EpisodeDownloadStatus } from './downloadQueue.js'
import type { DubbedSourceId } from './dubbedSources.js'
import type { EpisodeName, SeriesNames } from './seriesNames.js'
import { MAX_DAILY_DOWNLOADS, type DailyUse, type SiteLimits } from './siteLimits.js'

/** Whether a source may be asked now; `until` (ISO date) and `reason` are null when it may. */
export interface SourceState {
  source: DubbedSourceId
  state: 'normal' | 'paused' | 'dailyLimit'
  until: string | null
  reason: string | null
  /** Videos asked today. */
  daily: DailyUse
}

/** `GET /api/animesfhd/downloads`; a name is null when Sonarr does not give it. */
export interface DownloadsOverview {
  /** FenixFlix, then its reserve. */
  sources: SourceState[]
  items: (EpisodeDownloadStatus & { seriesId: number; seriesTitle: string | null; episode: EpisodeName | null })[]
  stoppedSeries: { seriesId: number; seriesTitle: string | null; reason: string; remaining: number }[]
}

function toSourceState(limits: SiteLimits): SourceState {
  const [block, base] = [limits.readBlock(), { source: limits.source.id, daily: limits.readDaily() }]
  if (!block) return { ...base, state: 'normal', until: null, reason: null }
  const { until } = block
  if (block.reason === 'dailyLimit') return { ...base, state: 'dailyLimit', until, reason: `teto de ${MAX_DAILY_DOWNLOADS} vídeos por dia` }
  return { ...base, state: 'paused', until, reason: block.blocksSearch ? 'o site recusou uma consulta' : 'o site recusou um vídeo' }
}

/**
 * The queue of the whole server and the limits of each source, from memory: it never asks a site.
 * @example res.json(await readDownloadsOverview({ queue, limits, names }))
 */
export async function readDownloadsOverview({ queue, limits, names }: { queue: DownloadQueue; limits: Record<DubbedSourceId, SiteLimits>; names: SeriesNames }): Promise<DownloadsOverview> {
  const { items, stoppedSeries } = queue.readAll()
  const seriesIds = [...new Set([...items, ...stoppedSeries].map(({ seriesId }) => seriesId))]
  const bySeries = new Map(await Promise.all(seriesIds.map(async (id) => [id, await names.read(id)] as const)))
  const titleOf = (seriesId: number) => bySeries.get(seriesId)?.title ?? null
  return {
    sources: [toSourceState(limits.fenixflix), toSourceState(limits.animesfhd)],
    items: items.map((item) => ({ ...item, seriesTitle: titleOf(item.seriesId), episode: bySeries.get(item.seriesId)?.episodes.get(item.episodeId) ?? null })),
    stoppedSeries: stoppedSeries.map((stopped) => ({ ...stopped, seriesTitle: titleOf(stopped.seriesId) })),
  }
}
