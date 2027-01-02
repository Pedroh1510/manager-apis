import { normalizeText } from '../normalizeText.js'

/** The fields of a Sonarr API v3 `/series` item this server reads. */
export interface RawSeries {
  id: number
  tvdbId?: number
  imdbId?: string
  title: string
  /** Folder of the series, as Sonarr sees it. */
  path?: string
  sortTitle: string
  /** Scene mappings; `seasonNumber` -1 or absent means the whole series. */
  alternateTitles?: { title: string; seasonNumber?: number }[]
  year: number
  status: string
  monitored?: boolean
  network?: string
  overview?: string
  /** ISO date the series was added to Sonarr */
  added?: string
  statistics?: { episodeFileCount: number; episodeCount: number; sizeOnDisk: number }
  seasons: { seasonNumber: number; monitored?: boolean; statistics?: { episodeFileCount: number; episodeCount: number } }[]
}

/** The fields of a Sonarr API v3 `/episode` item this server reads. */
export interface RawEpisode {
  id: number
  seriesId?: number
  seasonNumber: number
  episodeNumber: number
  title: string
  airDateUtc?: string
  hasFile: boolean
  monitored: boolean
  /** 0 or absent without a file; episodes of a double episode share it. */
  episodeFileId?: number
}

/** The fields of a Sonarr API v3 `/episodefile` item this server reads. */
export interface RawEpisodeFile {
  id: number
  size: number
  path?: string
  /** Name of the download it came from. */
  sceneName?: string
  dateAdded?: string
  /** Absent until Sonarr reads the file; `subtitles` is `eng/por`, empty without tracks. */
  mediaInfo?: { subtitles?: string; audioLanguages?: string } | null
}

export type EpisodeState = 'downloaded' | 'missing' | 'unaired' | 'tba'

export interface SeriesSummary {
  id: number
  title: string
  alternateTitles: string[]
  year: number
  status: string
  network: string
  episodeFileCount: number
  episodeCount: number
  /** bytes; 0 without files */
  sizeOnDisk: number
  /** ISO date; empty when Sonarr omits it */
  added: string
}

/** What it takes to find an anime in the library. */
export interface LibrarySeries {
  id: number
  /** null when Sonarr omits it */
  tvdbId: number | null
  /** The main title first, then every alternate one. */
  titles: string[]
  seasons: { seasonNumber: number; monitored: boolean }[]
}

export interface EpisodeDetail {
  id: number
  episodeNumber: number
  title: string
  airDateUtc: string | null
  state: EpisodeState
  monitored: boolean
  file: { id: number; size: number } | null
}

export interface SeasonDetail {
  seasonNumber: number
  monitored: boolean
  episodeFileCount: number
  episodeCount: number
  episodes: EpisodeDetail[]
}

/** One name across its seasons; `seasonNumbers: []` means the whole series (door 3). */
export interface AlternateTitle {
  title: string
  seasonNumbers: number[]
}

export interface SeriesDetail extends Omit<SeriesSummary, 'alternateTitles' | 'added'> {
  /** null when Sonarr omits it */
  tvdbId: number | null
  /** `tt<number>`; null when Sonarr does not know it */
  imdbId: string | null
  alternateTitles: AlternateTitle[]
  overview: string
  seasons: SeasonDetail[]
}

export const SPECIALS_SEASON = 0

/**
 * What the screen shows for an episode; the PR 3 "missing" list reuses this rule.
 * @example deriveEpisodeState(episode, new Date()) // 'missing'
 */
export function deriveEpisodeState(episode: RawEpisode, now: Date): EpisodeState {
  if (episode.hasFile) return 'downloaded'
  if (!episode.airDateUtc) return 'tba'
  return new Date(episode.airDateUtc) > now ? 'unaired' : 'missing'
}

const IMDB_ID = /^tt\d{1,15}$/

/** Only the known shape passes, since it goes into an address. @example toImdbId({ imdbId: '' }) // null */
export const toImdbId = ({ imdbId }: Pick<RawSeries, 'imdbId'>): string | null => (imdbId !== undefined && IMDB_ID.test(imdbId) ? imdbId : null)

/**
 * @example toSeriesSummary(await sonarr.get('/series/1'))
 */
export function toSeriesSummary(series: RawSeries): SeriesSummary {
  return {
    id: series.id,
    title: series.title,
    alternateTitles: (series.alternateTitles ?? []).map((alternate) => alternate.title),
    year: series.year,
    status: series.status,
    network: series.network ?? '',
    episodeFileCount: series.statistics?.episodeFileCount ?? 0,
    episodeCount: series.statistics?.episodeCount ?? 0,
    sizeOnDisk: series.statistics?.sizeOnDisk ?? 0,
    added: series.added ?? '',
  }
}

/**
 * @example toLibrarySeries(await sonarr.get('/series/1')).titles[0] // 'The Wire'
 */
export function toLibrarySeries({ id, tvdbId, title, alternateTitles = [], seasons }: RawSeries): LibrarySeries {
  return {
    id,
    tvdbId: tvdbId ?? null,
    titles: [title, ...alternateTitles.map((alternate) => alternate.title)],
    seasons: seasons.map(({ seasonNumber, monitored }) => ({ seasonNumber, monitored: monitored ?? false })),
  }
}

/**
 * Newest season first and specials last, because the airing season is the one people open.
 * @example buildSeriesDetail(series, episodes, files, new Date())
 */
export function buildSeriesDetail(series: RawSeries, episodes: RawEpisode[], files: RawEpisodeFile[], now: Date): SeriesDetail {
  const filesById = new Map(files.map(({ id, size }) => [id, { id, size }]))
  const { id, title, year, status, network, episodeFileCount, episodeCount, sizeOnDisk } = toSeriesSummary(series)
  const seasons = [...series.seasons].sort(compareSeasons).map((season) => ({
    seasonNumber: season.seasonNumber,
    monitored: season.monitored ?? false,
    episodeFileCount: season.statistics?.episodeFileCount ?? 0,
    episodeCount: season.statistics?.episodeCount ?? 0,
    episodes: episodesOfSeason(episodes, season.seasonNumber, filesById, now),
  }))
  return {
    id, title, year, status, network, episodeFileCount, episodeCount, sizeOnDisk,
    tvdbId: series.tvdbId ?? null,
    imdbId: toImdbId(series),
    alternateTitles: groupAlternateTitles(title, series.alternateTitles ?? []),
    overview: series.overview ?? '',
    seasons,
  }
}

const WHOLE_SERIES = -1

/** null stands for "whole series" while grouping, so one such entry wins over any season list. */
function mergeSeason(seasons: number[] | null, seasonNumber: number | undefined): number[] | null {
  if (seasons === null || seasonNumber === undefined || seasonNumber === WHOLE_SERIES) return null
  return seasons.includes(seasonNumber) ? seasons : [...seasons, seasonNumber]
}

/**
 * Sonarr repeats a name per season and spelling; door 3 groups them and drops the main title.
 * @example groupAlternateTitles('Severance', [{ title: 'Scissione', seasonNumber: -1 }]) // [{ title: 'Scissione', seasonNumbers: [] }]
 */
function groupAlternateTitles(mainTitle: string, entries: { title: string; seasonNumber?: number }[]): AlternateTitle[] {
  const groups = new Map<string, { title: string; seasons: number[] | null }>()
  for (const entry of entries) {
    const key = normalizeText(entry.title)
    if (key === normalizeText(mainTitle)) continue
    const group = groups.get(key) ?? { title: entry.title, seasons: [] }
    groups.set(key, { title: group.title, seasons: mergeSeason(group.seasons, entry.seasonNumber) })
  }
  return [...groups.values()].map(({ title, seasons }) => ({ title, seasonNumbers: seasons ? [...seasons].sort((a, b) => a - b) : [] }))
}

function compareSeasons(a: { seasonNumber: number }, b: { seasonNumber: number }): number {
  if (a.seasonNumber === SPECIALS_SEASON) return 1
  if (b.seasonNumber === SPECIALS_SEASON) return -1
  return b.seasonNumber - a.seasonNumber
}

function episodesOfSeason(episodes: RawEpisode[], seasonNumber: number, filesById: Map<number, RawEpisodeFile>, now: Date): EpisodeDetail[] {
  return episodes
    .filter((episode) => episode.seasonNumber === seasonNumber)
    .sort((a, b) => a.episodeNumber - b.episodeNumber)
    .map((episode) => ({
      id: episode.id,
      episodeNumber: episode.episodeNumber,
      title: episode.title,
      airDateUtc: episode.airDateUtc ?? null,
      state: deriveEpisodeState(episode, now),
      monitored: episode.monitored,
      file: filesById.get(episode.episodeFileId ?? 0) ?? null,
    }))
}
