import { normalizeText } from '../normalizeText.js'
import { isWithoutRelease } from './noRelease.js'

export const MISSING_PAGE_SIZE = 20
/** Sonarr cannot filter `/wanted/missing`, so a filter or a sort reads all of it in pages of this size. */
export const MISSING_SCAN_PAGE_SIZE = 1000

/** The fields of a Sonarr API v3 `/wanted/missing` record (with `includeSeries=true`) this server reads. */
export interface RawMissingEpisode {
  id: number
  seriesId: number
  seasonNumber: number
  episodeNumber: number
  title: string
  airDateUtc?: string
  monitored?: boolean
  hasFile?: boolean
  /** Absent when Sonarr never searched it. */
  lastSearchTime?: string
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
  /** null when Sonarr never searched it. */
  lastSearchTime: string | null
  isWithoutRelease: boolean
}

/** By the last search: the most recent or the oldest first. */
export type MissingSort = 'searchedLast' | 'searchedFirst'

export interface MissingOptions {
  /** Keeps only the series whose title contains it; absent or blank means every series. */
  seriesName?: string
  onlyWithoutRelease?: boolean
  /** Absent means newest air date first. */
  sort?: MissingSort
}

/** What the "Sem lançamento" mark needs besides the episode. */
export interface ReleaseContext {
  queuedIds: ReadonlySet<number>
  now: Date
}

export interface MissingPage {
  page: number
  pageSize: number
  totalRecords: number
  records: MissingEpisode[]
  /** Only with a filter: every episode that matches, whatever the page, so "search all" can stay within it. */
  filteredEpisodeIds?: number[]
}

function toMissingEpisode(episode: RawMissingEpisode, { queuedIds, now }: ReleaseContext): MissingEpisode {
  return {
    episodeId: episode.id,
    seriesId: episode.seriesId,
    seriesTitle: episode.series?.title ?? '',
    seasonNumber: episode.seasonNumber,
    episodeNumber: episode.episodeNumber,
    title: episode.title,
    airDateUtc: episode.airDateUtc ?? null,
    lastSearchTime: episode.lastSearchTime ?? null,
    isWithoutRelease: isWithoutRelease(episode, queuedIds, now),
  }
}

/** @example toMissingPage(rawFromSonarr, { queuedIds, now }).records[0].seriesTitle // 'The Wire' */
export function toMissingPage(raw: RawMissingPage, context: ReleaseContext): MissingPage {
  return {
    page: raw.page,
    pageSize: raw.pageSize,
    totalRecords: raw.totalRecords,
    records: raw.records.map((episode) => toMissingEpisode(episode, context)),
  }
}

/** The never searched go last either way; ties keep Sonarr's order. */
function sortMissing(episodes: MissingEpisode[], sort: MissingSort | undefined): MissingEpisode[] {
  if (!sort) return episodes
  const direction = sort === 'searchedLast' ? -1 : 1
  return [...episodes].sort((a, b) => {
    if (!a.lastSearchTime || !b.lastSearchTime) return Number(!a.lastSearchTime) - Number(!b.lastSearchTime)
    return direction * (Date.parse(a.lastSearchTime) - Date.parse(b.lastSearchTime))
  })
}

const isFiltering = ({ seriesName = '', onlyWithoutRelease = false }: MissingOptions): boolean => onlyWithoutRelease || seriesName.trim() !== ''

/** True when one page of Sonarr is not enough to answer. @example needsEveryMissing({ sort: 'searchedLast' }) // true */
export function needsEveryMissing(options: MissingOptions): boolean {
  return isFiltering(options) || options.sort !== undefined
}

/**
 * One page of every missing episode, filtered and sorted. The name ignores case and accents.
 * @example toFilteredMissingPage(everyRawEpisode, 1, { seriesName: 'pokemon' }, { queuedIds, now }).totalRecords // 25
 */
export function toFilteredMissingPage(episodes: RawMissingEpisode[], page: number, options: MissingOptions, context: ReleaseContext): MissingPage {
  const wanted = normalizeText((options.seriesName ?? '').trim())
  const matching = episodes
    .map((episode) => toMissingEpisode(episode, context))
    .filter((episode) => normalizeText(episode.seriesTitle).includes(wanted) && (!options.onlyWithoutRelease || episode.isWithoutRelease))
  const sorted = sortMissing(matching, options.sort)
  const start = (page - 1) * MISSING_PAGE_SIZE
  return {
    page,
    pageSize: MISSING_PAGE_SIZE,
    totalRecords: sorted.length,
    records: sorted.slice(start, start + MISSING_PAGE_SIZE),
    ...(isFiltering(options) && { filteredEpisodeIds: sorted.map(({ episodeId }) => episodeId) }),
  }
}
