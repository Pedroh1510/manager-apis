import { LingarrGatewayError } from '../lingarr/lingarrGateway.js'
import type { JsonLogger } from '../logger.js'

type SeriesByEpisode = ReadonlyMap<number, number>

export const INDEX_MAX_AGE_MS = 60 * 60 * 1000
/** An episode Lingarr no longer has stays unknown, so it must not trigger a read at every poll. */
export const INDEX_RETRY_MS = 5 * 60 * 1000

/**
 * Lingarr episode id -> Sonarr series id. Reading it means listing the whole Lingarr library, so it is kept for an hour.
 * @example (await index.seriesOf([70])).get(70) // 1
 */
export class EpisodeSeriesIndex {
  private known: SeriesByEpisode = new Map()
  private readAt = -Infinity
  private reading: Promise<void> | undefined

  constructor(
    private readonly read: () => Promise<Map<number, number>>,
    private readonly logger: JsonLogger,
    private readonly now: () => number = Date.now,
  ) {}

  /** The whole index; an episode missing from it has no known series. */
  async seriesOf(episodeIds: number[]): Promise<SeriesByEpisode> {
    if (this.reading || this.isStaleFor(episodeIds)) await (this.reading ??= this.refresh())
    return this.known
  }

  private isStaleFor(episodeIds: number[]): boolean {
    if (episodeIds.length === 0) return false
    const age = this.now() - this.readAt
    return age >= INDEX_MAX_AGE_MS || (age >= INDEX_RETRY_MS && episodeIds.some((id) => !this.known.has(id)))
  }

  /** The series is only a link next to the title, so a failure keeps the old index instead of failing the queue. */
  private async refresh(): Promise<void> {
    this.readAt = this.now()
    try {
      this.known = await this.read()
    } catch (error: unknown) {
      if (!(error instanceof LingarrGatewayError)) throw error
      this.logger.error('lingarr library read failed', { reason: error.message })
    } finally {
      this.reading = undefined
    }
  }
}
