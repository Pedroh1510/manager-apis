import type { RawEpisode, RawEpisodeFile } from './seriesDetail.js'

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

/**
 * Languages of the tracks inside a file, as Sonarr names them. An empty list is a file without tracks; null is a file
 * Sonarr has not read.
 * @example embeddedLanguagesOf({ id: 1, size: 1, mediaInfo: { subtitles: 'eng/chi' } }) // ['eng', 'chi']
 */
export function embeddedLanguagesOf({ mediaInfo }: RawEpisodeFile): string[] | null {
  return mediaInfo?.subtitles?.split('/').filter((language) => language !== '') ?? null
}

const twoDigits = (value: number) => String(value).padStart(2, '0')

/**
 * `S01E03`, or `S01E03E04` for a double episode; needs at least one episode.
 * @example episodeCodeOf([{ seasonNumber: 1, episodeNumber: 3 }]) // 'S01E03'
 */
export function episodeCodeOf(episodes: { seasonNumber: number; episodeNumber: number }[]): string {
  return `S${twoDigits(episodes[0].seasonNumber)}${episodes.map(({ episodeNumber }) => `E${twoDigits(episodeNumber)}`).join('')}`
}
