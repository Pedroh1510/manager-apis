import type { RawEpisode } from './seriesDetail.js'

/** What a deletion touches: the files to remove and every episode stored in them. */
export interface FilesToDelete {
  fileIds: number[]
  episodeIds: number[]
}

/**
 * One file can hold several episodes (S01E01E02), so the episodes come from the files, not from the request.
 * @example selectFiles(episodes, (episode) => episode.seasonNumber === 1) // { fileIds: [501], episodeIds: [11, 12] }
 */
export function selectFiles(episodes: RawEpisode[], isTarget: (episode: RawEpisode) => boolean): FilesToDelete {
  const fileIds = new Set(episodes.filter(isTarget).flatMap((episode) => episode.episodeFileId || []))
  const episodeIds = episodes.filter((episode) => fileIds.has(episode.episodeFileId ?? 0)).map((episode) => episode.id)
  return { fileIds: [...fileIds], episodeIds }
}
