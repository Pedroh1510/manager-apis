import { deriveEpisodeState, toImdbId, type EpisodeState, type RawEpisode, type RawSeries } from './seriesDetail.js'

/** What `/series` and `/episode` say about the numbering of a series, besides what the other screens read; `runtime` in minutes, 0 when unknown. */
export type RawNumberedSeries = Pick<RawSeries, 'title' | 'imdbId'> & { seriesType?: string; runtime?: number }
export type RawNumberedEpisode = RawEpisode & { absoluteEpisodeNumber?: number; runtime?: number }

export interface NumberedEpisode {
  id: number
  seasonNumber: number
  episodeNumber: number
  /** null when Sonarr does not know it; only a "Série anime" uses it. */
  absoluteNumber: number | null
  title: string
  state: EpisodeState
  monitored: boolean
  /** Of the episode, else of the series; null when Sonarr knows neither. */
  runtimeSeconds: number | null
}

export interface SeriesNumbering {
  title: string
  /** `tt<number>`; null when Sonarr does not know it. */
  imdbId: string | null
  /** "Série anime": Sonarr also numbers it by the absolute episode. */
  isAnime: boolean
  episodes: NumberedEpisode[]
}

const ANIME_TYPE = 'anime'
const SECONDS_PER_MINUTE = 60

/** @example toSeriesNumbering(series, episodes, new Date()).episodes[0].absoluteNumber // 1 */
export function toSeriesNumbering(series: RawNumberedSeries, episodes: RawNumberedEpisode[], now: Date): SeriesNumbering {
  return {
    title: series.title,
    imdbId: toImdbId(series),
    isAnime: series.seriesType === ANIME_TYPE,
    episodes: episodes.map((episode) => ({
      id: episode.id,
      seasonNumber: episode.seasonNumber,
      episodeNumber: episode.episodeNumber,
      absoluteNumber: episode.absoluteEpisodeNumber ?? null,
      title: episode.title,
      state: deriveEpisodeState(episode, now),
      monitored: episode.monitored,
      runtimeSeconds: (episode.runtime || series.runtime || 0) * SECONDS_PER_MINUTE || null,
    })),
  }
}
