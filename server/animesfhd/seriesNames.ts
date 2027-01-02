import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { TtlCache } from '../ttlCache.js'

export interface EpisodeName {
  seasonNumber: number
  episodeNumber: number
  title: string
}

export interface NamesOfSeries {
  /** null when Sonarr did not answer. */
  title: string | null
  /** By episode id. */
  episodes: ReadonlyMap<number, EpisodeName>
}

export const NAMES_TTL_MS = 10 * 60 * 1000
/** Short, so the names show up soon after Sonarr is back; the screen asks every few seconds. */
export const RETRY_MS = 60 * 1000

/**
 * The titles behind the ids of the download queue, from Sonarr, kept in memory for some minutes.
 * @example (await new SeriesNames(sonarr, logger).read(7)).episodes.get(113)?.title
 */
export class SeriesNames {
  private readonly cache: TtlCache<NamesOfSeries>

  constructor(private readonly sonarr: Pick<SonarrGateway, 'getSeriesNumbering'>, private readonly logger: JsonLogger, now: () => number = Date.now) {
    this.cache = new TtlCache(now)
  }

  /** Never rejects: the queue is shown without names when Sonarr does not answer. */
  read(seriesId: number): Promise<NamesOfSeries> {
    let ttlMs = NAMES_TTL_MS
    const load = async (): Promise<NamesOfSeries> => {
      try {
        const { title, episodes } = await this.sonarr.getSeriesNumbering(seriesId)
        return { title, episodes: new Map(episodes.map((episode) => [episode.id, { seasonNumber: episode.seasonNumber, episodeNumber: episode.episodeNumber, title: episode.title }])) }
      } catch (error: unknown) {
        this.logger.error('animesfhd series names unavailable', { seriesId, reason: error instanceof Error ? error.message : String(error) })
        ttlMs = RETRY_MS
        return { title: null, episodes: new Map() }
      }
    }
    return this.cache.get(String(seriesId), load, () => ttlMs)
  }
}
