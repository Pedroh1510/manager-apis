import type { SonarrConfig } from '../config.js'
import { embeddedLanguagesOf, episodeCodeOf } from '../sonarr/episodeFiles.js'
import type { RawEpisode, RawEpisodeFile, RawSeries } from '../sonarr/seriesDetail.js'
import { SonarrClient } from '../sonarr/sonarrClient.js'

export interface SeriesFile {
  /** Sonarr's id; an episode downloaded again gets another one. */
  id: number
  path: string
  /** bytes */
  size: number
  /** Languages of the embedded subtitles; null while Sonarr has not read the file. */
  subtitles: string[] | null
  /** e.g. `S01E03` */
  episode: string
  /** Sonarr ids; more than one for a double episode. */
  episodeIds: number[]
}

export interface SeriesFiles {
  id: number
  title: string
  path: string
  files: SeriesFile[]
}

/** What the cleaning needs from Sonarr; the fake in server/test implements it too. */
export interface SeriesFilesGateway {
  readSeriesFiles(seriesId: number): Promise<SeriesFiles>
}

/**
 * Sonarr API v3 for every file of a series, whatever its age.
 * @example (await new FetchSeriesFilesGateway(config.sonarr).readSeriesFiles(217)).files[0].episode // 'S01E01'
 */
export class FetchSeriesFilesGateway implements SeriesFilesGateway {
  private readonly client: SonarrClient

  constructor(config: SonarrConfig) {
    this.client = new SonarrClient(config)
  }

  async readSeriesFiles(seriesId: number): Promise<SeriesFiles> {
    const [series, episodes, files] = await Promise.all([
      this.client.getJson<RawSeries & { path: string }>(`/series/${seriesId}`),
      this.client.getJson<RawEpisode[]>(`/episode?seriesId=${seriesId}`),
      this.client.getJson<RawEpisodeFile[]>(`/episodefile?seriesId=${seriesId}`),
    ])
    return { id: series.id, title: series.title, path: series.path, files: files.flatMap((file) => toSeriesFile(file, episodes)) }
  }
}

function toSeriesFile(file: RawEpisodeFile, allEpisodes: RawEpisode[]): SeriesFile[] {
  const episodes = allEpisodes.filter(({ episodeFileId }) => episodeFileId === file.id)
  if (!file.path || episodes.length === 0) return []
  return [{ id: file.id, path: file.path, size: file.size, subtitles: embeddedLanguagesOf(file), episode: episodeCodeOf(episodes), episodeIds: episodes.map(({ id }) => id) }]
}
