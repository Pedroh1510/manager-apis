import { normalizeText } from '../normalizeText.js'

export const MISSING_PAGE_SIZE = 20
/** Sonarr cannot filter `/wanted/missing` by name, so a name filter reads all of it in pages of this size. */
export const MISSING_SCAN_PAGE_SIZE = 1000

/** The fields of a Sonarr API v3 `/wanted/missing` record (with `includeSeries=true`) this server reads. */
export interface RawMissingEpisode {
  id: number
  seriesId: number
  seasonNumber: number
  episodeNumber: number
  title: string
  airDateUtc?: string
  series?: { title: string }
}

export interface RawMissingPage {
  page: number
  pageSize: number
  totalRecords: number
  records: RawMissingEpisode[]
}

export interface MissingEpisode {
  episodeId: number
  seriesId: number
  seriesTitle: string
  seasonNumber: number
  episodeNumber: number
  title: string
  airDateUtc: string | null
}

export interface MissingPage {
  page: number
  pageSize: number
  totalRecords: number
  records: MissingEpisode[]
  /** Only with a name filter: every episode that matches, whatever the page, so "search all" can stay within it. */
  filteredEpisodeIds?: number[]
}

function toMissingEpisode(episode: RawMissingEpisode): MissingEpisode {
  return {
    episodeId: episode.id,
    seriesId: episode.seriesId,
    seriesTitle: episode.series?.title ?? '',
    seasonNumber: episode.seasonNumber,
    episodeNumber: episode.episodeNumber,
    title: episode.title,
    airDateUtc: episode.airDateUtc ?? null,
  }
}

/** @example toMissingPage(rawFromSonarr).records[0].seriesTitle // 'The Wire' */
export function toMissingPage(raw: RawMissingPage): MissingPage {
  return {
    page: raw.page,
    pageSize: raw.pageSize,
    totalRecords: raw.totalRecords,
    records: raw.records.map(toMissingEpisode),
  }
}

/**
 * One page of the episodes whose series title contains the name, ignoring case and accents.
 * @example toFilteredMissingPage(everyRawEpisode, 'pokemon', 1).totalRecords // 25
 */
export function toFilteredMissingPage(episodes: RawMissingEpisode[], seriesName: string, page: number): MissingPage {
  const wanted = normalizeText(seriesName.trim())
  const matching = episodes.filter((episode) => normalizeText(episode.series?.title ?? '').includes(wanted))
  const start = (page - 1) * MISSING_PAGE_SIZE
  return {
    page,
    pageSize: MISSING_PAGE_SIZE,
    totalRecords: matching.length,
    records: matching.slice(start, start + MISSING_PAGE_SIZE).map(toMissingEpisode),
    filteredEpisodeIds: matching.map((episode) => episode.id),
  }
}
