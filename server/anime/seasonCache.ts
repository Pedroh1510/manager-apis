import { MAX_ENTRIES, TtlCache } from '../ttlCache.js'

export type SeasonName = 'winter' | 'spring' | 'summer' | 'fall'
/** The list types the screen offers; `music` is left out (decision Q4 of anime-season). */
export type AnimeType = 'tv' | 'movie' | 'ova' | 'special' | 'ona'

export const SEASON_NAMES: SeasonName[] = ['winter', 'spring', 'summer', 'fall']
export const ANIME_TYPES: AnimeType[] = ['tv', 'movie', 'ova', 'special', 'ona']

export type SeasonQuery = { kind: 'season'; year: number; season: SeasonName; type: AnimeType } | { kind: 'upcoming'; type: AnimeType }

const HOUR_MS = 60 * 60 * 1000
/** Current, future and upcoming lists still move: scores, members, new entries. */
export const FRESH_TTL_MS = 6 * HOUR_MS
/** A past season barely changes. */
export const PAST_TTL_MS = 7 * 24 * HOUR_MS

const MONTHS_PER_SEASON = 3

/**
 * Whether `query` is a season before the one `now` falls in (UTC months: jan–mar winter …).
 * @example isPastSeason({ kind: 'season', year: 2026, season: 'summer', type: 'tv' }, Date.UTC(2026, 9, 18)) // true
 */
export function isPastSeason(query: SeasonQuery, now: number): boolean {
  if (query.kind === 'upcoming') return false
  const date = new Date(now)
  const current = date.getUTCFullYear() * 4 + Math.floor(date.getUTCMonth() / MONTHS_PER_SEASON)
  return query.year * 4 + SEASON_NAMES.indexOf(query.season) < current
}

function cacheKey(query: SeasonQuery): string {
  return query.kind === 'upcoming' ? `upcoming-${query.type}` : `${query.year}-${query.season}-${query.type}`
}

/**
 * In-memory season lists (door 2), kept longer for past seasons; see `TtlCache` for sharing and eviction.
 * @example const list = await cache.get(query, () => gateway.readSeason(2026, 'fall', 'tv'))
 */
export class SeasonCache<T> {
  private readonly cache: TtlCache<T>

  constructor(private readonly now: () => number = Date.now, maxEntries = MAX_ENTRIES) {
    this.cache = new TtlCache(now, maxEntries)
  }

  get(query: SeasonQuery, load: () => Promise<T>): Promise<T> {
    return this.cache.get(cacheKey(query), load, () => (isPastSeason(query, this.now()) ? PAST_TTL_MS : FRESH_TTL_MS))
  }
}
