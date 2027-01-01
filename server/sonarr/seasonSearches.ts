import type { RawMissingEpisode } from './missingEpisodes.js'
import { deriveEpisodeState, SPECIALS_SEASON, type RawEpisode } from './seriesDetail.js'

/** A season to search, and the asked episodes that search covers. */
export interface SeasonSearch {
  seriesId: number
  seasonNumber: number
  episodeIds: number[]
}

/**
 * The seasons whose every missing episode was asked for. They may still have files or unaired episodes, which Sonarr's
 * missing list does not show: confirm each with `isWholeSeasonMissing`.
 * @example seasonsFullyAsked([60, 59], missing) // [{ seriesId: 1, seasonNumber: 5, episodeIds: [60, 59] }]
 */
export function seasonsFullyAsked(askedIds: number[], missing: RawMissingEpisode[]): SeasonSearch[] {
  const asked = new Set(askedIds)
  const seasons = new Map<string, RawMissingEpisode[]>()
  for (const episode of missing) {
    if (episode.seasonNumber === SPECIALS_SEASON) continue
    const key = `${episode.seriesId}:${episode.seasonNumber}`
    seasons.set(key, [...(seasons.get(key) ?? []), episode])
  }
  return [...seasons.values()]
    .filter((episodes) => episodes.every(({ id }) => asked.has(id)))
    .map((episodes) => ({ seriesId: episodes[0].seriesId, seasonNumber: episodes[0].seasonNumber, episodeIds: episodes.map(({ id }) => id) }))
}

/**
 * True when no episode of the season has a file or is still to air. Unmonitored ones count too, because Sonarr refuses a
 * season pack while any episode has not aired.
 * @example isWholeSeasonMissing(episodesOfTheSeries, 2, new Date())
 */
export function isWholeSeasonMissing(episodes: RawEpisode[], seasonNumber: number, now: Date): boolean {
  const season = episodes.filter((episode) => episode.seasonNumber === seasonNumber)
  return season.length > 0 && season.every((episode) => deriveEpisodeState(episode, now) === 'missing')
}
