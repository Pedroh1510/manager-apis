import { deriveEpisodeState, type EpisodeState, type RawEpisode, type RawSeries } from './seriesDetail.js'

/** What `/series` and `/episode` say about the numbering of a series, besides what the other screens read. */
export type RawNumberedSeries = Pick<RawSeries, 'title'> & { seriesType?: string }
export type RawNumberedEpisode = RawEpisode & { absoluteEpisodeNumber?: number }

export interface NumberedEpisode {
  id: number
  seasonNumber: number
  episodeNumber: number
  /** null when Sonarr does not know it; only a "Série anime" uses it. */
  absoluteNumber: number | null
  title: string
  state: EpisodeState
  monitored: boolean
}

export interface SeriesNumbering {
  title: string
  /** "Série anime": Sonarr also numbers it by the absolute episode. */
  isAnime: boolean
  episodes: NumberedEpisode[]
}

const ANIME_TYPE = 'anime'

/** @example toSeriesNumbering(series, episodes, new Date()).episodes[0].absoluteNumber // 1 */
export function toSeriesNumbering(series: RawNumberedSeries, episodes: RawNumberedEpisode[], now: Date): SeriesNumbering {
  return {
    title: series.title,
    isAnime: series.seriesType === ANIME_TYPE,
    episodes: episodes.map((episode) => ({
      id: episode.id,
      seasonNumber: episode.seasonNumber,
      episodeNumber: episode.episodeNumber,
      absoluteNumber: episode.absoluteEpisodeNumber ?? null,
      title: episode.title,
      state: deriveEpisodeState(episode, now),
      monitored: episode.monitored,
    })),
  }
}
