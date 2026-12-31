import type { AnimeIdMap } from '../anime/animeIdList.js'

/** The fields of a Sonarr API v3 `/series/lookup` item this server reads or sends back on add. */
export interface RawLookupSeries {
  /** Present only when the series is already in the library. */
  id?: number
  tvdbId: number
  title: string
  year: number
  /** `continuing`, `ended` or `upcoming`. */
  status: string
  network?: string
  overview?: string
  genres?: string[]
  remotePoster?: string
  seasons: unknown[]
  images: unknown[]
}

export interface SeriesLookupResult {
  tvdbId: number
  title: string
  year: number
  status: string
  network: string | null
  overview: string | null
  genres: string[]
  remotePoster: string | null
  seriesId: number | null
}

/** `GET /api/sonarr/lookup` item. */
export interface SeriesLookupItem extends SeriesLookupResult {
  isAnimation: boolean
}

export const LOOKUP_TTL_MS = 10 * 60 * 1000

const ANIMATION_GENRES = ['Anime', 'Animation']

export const SERIES_TYPES = ['standard', 'anime', 'daily'] as const
export type SeriesType = (typeof SERIES_TYPES)[number]

/** Passed to Sonarr's `addOptions.monitor` as is (decision A5). */
export const MONITOR_OPTIONS = ['all', 'future', 'none', 'firstSeason', 'lastSeason'] as const
export type MonitorOption = (typeof MONITOR_OPTIONS)[number]

export interface AddSeriesInput {
  tvdbId: number
  qualityProfileId: number
  rootFolderPath: string
  seriesType: SeriesType
  monitor: MonitorOption
  searchForMissingEpisodes: boolean
}

export interface AddOptions {
  qualityProfiles: { id: number; name: string }[]
  rootFolders: { path: string; freeSpace: number }[]
}

/** @example toLookupResult(rawFromSonarr).seriesId // null when not in the library */
export function toLookupResult(series: RawLookupSeries): SeriesLookupResult {
  return {
    tvdbId: series.tvdbId,
    title: series.title,
    year: series.year,
    status: series.status,
    network: series.network || null,
    overview: series.overview || null,
    genres: series.genres ?? [],
    remotePoster: series.remotePoster || null,
    seriesId: series.id ?? null,
  }
}

/**
 * Cache key of a term: case and spacing do not change what Sonarr finds. Diacritics stay, since
 * dropping them would also make "が" and "か" one term.
 * @example lookupCacheKey('  One  PIECE ') // 'one piece'
 */
export function lookupCacheKey(term: string): string {
  return term.trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * TheTVDB often leaves the genre out of anime, so being in the anime id list counts too.
 * @example markAnimation(await gateway.lookupSeries('frieren'), await animeIds.read())
 */
export function markAnimation(results: SeriesLookupResult[], animeIds: AnimeIdMap): SeriesLookupItem[] {
  const animeTvdbIds = new Set([...animeIds.values()].map(({ tvdbId }) => tvdbId))
  return results.map((series) => ({
    ...series,
    isAnimation: animeTvdbIds.has(series.tvdbId) || series.genres.some((genre) => ANIMATION_GENRES.includes(genre)),
  }))
}

/**
 * Sonarr's POST /series body: identity from the lookup, choices from the admin (door 1).
 * @example buildAddSeriesBody(lookup, input).addOptions // { monitor: 'all', searchForMissingEpisodes: true }
 */
export function buildAddSeriesBody(series: RawLookupSeries, input: AddSeriesInput): Record<string, unknown> {
  const { qualityProfileId, rootFolderPath, seriesType, monitor, searchForMissingEpisodes } = input
  return {
    title: series.title,
    tvdbId: series.tvdbId,
    seasons: series.seasons,
    images: series.images,
    qualityProfileId,
    rootFolderPath,
    seriesType,
    seasonFolder: true,
    monitored: true,
    addOptions: { monitor, searchForMissingEpisodes },
  }
}
