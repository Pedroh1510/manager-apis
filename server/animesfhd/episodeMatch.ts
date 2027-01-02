import { SPECIALS_SEASON } from '../sonarr/seriesDetail.js'
import type { NumberedEpisode, SeriesNumbering } from '../sonarr/seriesNumbering.js'

/** One episode of an AnimesFHD entry. */
export interface EntryVideo {
  id: string
  title: string
  season: number
  episode: number
}

export interface EpisodeMatch {
  /** Position in the whole entry, starting at 1. */
  number: number
  video: EntryVideo
  /** null when Sonarr has no such episode. */
  episode: NumberedEpisode | null
}

const byNumber = (a: { season: number; episode: number }, b: { season: number; episode: number }) => a.season - b.season || a.episode - b.episode

/** The entry usually puts everything in "season 1", and then its own number is kept: a hole must not shift the rest. */
function numberVideos(videos: EntryVideo[]): { number: number; video: EntryVideo }[] {
  const regular = videos.filter(({ season }) => season > SPECIALS_SEASON).sort(byNumber)
  const hasOneSeason = new Set(regular.map(({ season }) => season)).size <= 1
  const numbered = regular.map((video, index) => ({ number: hasOneSeason ? video.episode : index + 1, video }))
  return numbered.filter(({ number }, index) => index === 0 || numbered[index - 1].number !== number)
}

function indexEpisodes({ isAnime, episodes }: SeriesNumbering): Map<number, NumberedEpisode> {
  const regular = episodes.filter(({ seasonNumber }) => seasonNumber !== SPECIALS_SEASON)
  const absolute = regular.flatMap((episode): [number, NumberedEpisode][] => (episode.absoluteNumber === null ? [] : [[episode.absoluteNumber, episode]]))
  if (isAnime && absolute.length > 0) return new Map(absolute)
  const ordered = [...regular].sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber)
  return new Map(ordered.map((episode, index) => [index + 1, episode]))
}

/**
 * Ties each episode of the entry to one of the series: by absolute number in a "Série anime", by order in the others.
 * @example matchEpisodes(entry.videos, numbering)[12] // { number: 13, video, episode: S02E01 }
 */
export function matchEpisodes(videos: EntryVideo[], numbering: SeriesNumbering): EpisodeMatch[] {
  const episodes = indexEpisodes(numbering)
  return numberVideos(videos).map(({ number, video }) => ({ number, video, episode: episodes.get(number) ?? null }))
}
