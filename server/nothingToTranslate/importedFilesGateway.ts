import { basename, dirname } from 'node:path'
import type { SonarrConfig } from '../config.js'
import type { RawEpisode, RawEpisodeFile, RawSeries } from '../sonarr/seriesDetail.js'
import { SonarrClient } from '../sonarr/sonarrClient.js'
import { SONARR_DELETE_TIMEOUT_MS } from '../sonarr/sonarrGateway.js'

/** The fields of a Sonarr API v3 history record this server reads; `data` always has string values. */
export interface RawHistoryRecord {
  /** What `history/failed/{id}` takes. */
  id: number
  episodeId: number
  /** e.g. `grabbed`, `downloadFolderImported`, `downloadFailed` */
  eventType: string
  sourceTitle: string
  downloadId?: string
  data: { guid?: string; torrentInfoHash?: string; fileId?: string; importedPath?: string }
}

/** A file Sonarr has just put in the library, with what it holds. */
export interface ImportedFile {
  id: number
  seriesId: number
  seriesTitle: string
  path: string
  /** The name it was downloaded with, or the file name when Sonarr did not keep it. */
  release: string
  /** Languages of the embedded subtitles; null while Sonarr has not read the file. */
  subtitles: string[] | null
  episodes: { id: number; seasonNumber: number; episodeNumber: number }[]
  /** Sonarr only downloads again for a monitored series and episode. */
  monitored: boolean
}

/** Without a recycle bin Sonarr erases the file for good, so nothing is deleted. */
export class RecycleBinOffError extends Error {
  constructor() {
    super('A Lixeira do Sonarr está desligada: o arquivo seria apagado de vez')
  }
}

/** What the check of imported files needs from Sonarr; the fake in server/test implements it too. */
export interface ImportedFilesGateway {
  listFilesSince(seriesId: number, since: Date): Promise<ImportedFile[]>
  /** Names of the files in the folder of `path`; empty when Sonarr cannot read it. */
  listFolderOf(path: string): Promise<string[]>
  readSeriesHistory(seriesId: number): Promise<RawHistoryRecord[]>
  hasFile(fileId: number): Promise<boolean>
  /** @throws RecycleBinOffError */
  assertRecycleBin(): Promise<void>
  /** Moves the file to the recycle bin and keeps its episodes monitored. @throws RecycleBinOffError */
  recycleFile(fileId: number, episodeIds: number[]): Promise<void>
  /** Blocks the release and, when `searchesAfterFailure`, starts a search. It never touches the file. */
  markGrabFailed(grabId: number): Promise<void>
  searchesAfterFailure(): Promise<boolean>
}

type RawImportedFile = RawEpisodeFile & { path: string; dateAdded: string }

interface RawMediaManagement {
  recycleBin?: string
  autoUnmonitorPreviouslyDownloadedEpisodes: boolean
}

/**
 * Sonarr API v3 for files already imported.
 * @example await new FetchImportedFilesGateway(config.sonarr).listFilesSince(217, yesterday)
 */
export class FetchImportedFilesGateway implements ImportedFilesGateway {
  private readonly client: SonarrClient

  constructor(config: SonarrConfig) {
    this.client = new SonarrClient(config)
  }

  async listFilesSince(seriesId: number, since: Date): Promise<ImportedFile[]> {
    const files = (await this.client.getJson<RawImportedFile[]>(`/episodefile?seriesId=${seriesId}`)).filter(({ dateAdded }) => new Date(dateAdded) >= since)
    if (files.length === 0) return []
    const [series, episodes] = await Promise.all([
      this.client.getJson<RawSeries>(`/series/${seriesId}`),
      this.client.getJson<RawEpisode[]>(`/episode?seriesId=${seriesId}`),
    ])
    return files.map((file) => toImportedFile(file, series, episodes)).filter((file) => file.episodes.length > 0)
  }

  async listFolderOf(path: string): Promise<string[]> {
    // Without the trailing slash Sonarr lists the parent folder.
    const params = new URLSearchParams({ path: `${dirname(path)}/`, includeFiles: 'true' })
    const folder = await this.client.getJson<{ files?: { name: string }[] }>(`/filesystem?${params}`)
    return (folder.files ?? []).map(({ name }) => name)
  }

  readSeriesHistory(seriesId: number): Promise<RawHistoryRecord[]> {
    return this.client.getJson<RawHistoryRecord[]>(`/history/series?seriesId=${seriesId}`)
  }

  async hasFile(fileId: number): Promise<boolean> {
    const gone = new Error(`arquivo ${fileId} não está mais no Sonarr`)
    try {
      await this.client.request(`/episodefile/${fileId}`, { notFound: () => gone })
      return true
    } catch (error: unknown) {
      if (error === gone) return false
      throw error
    }
  }

  async assertRecycleBin(): Promise<void> {
    await this.readRecyclingConfig()
  }

  async recycleFile(fileId: number, episodeIds: number[]): Promise<void> {
    const { autoUnmonitorPreviouslyDownloadedEpisodes } = await this.readRecyclingConfig()
    await this.client.request(`/episodefile/${fileId}`, { method: 'DELETE', timeoutMs: SONARR_DELETE_TIMEOUT_MS })
    if (!autoUnmonitorPreviouslyDownloadedEpisodes) return
    await this.client.request('/episode/monitor', { method: 'PUT', body: { episodeIds, monitored: true } })
  }

  async markGrabFailed(grabId: number): Promise<void> {
    await this.client.request(`/history/failed/${grabId}`, { method: 'POST' })
  }

  async searchesAfterFailure(): Promise<boolean> {
    const config = await this.client.getJson<{ autoRedownloadFailed: boolean; autoRedownloadFailedFromInteractiveSearch: boolean }>('/config/downloadclient')
    return config.autoRedownloadFailed && config.autoRedownloadFailedFromInteractiveSearch
  }

  private async readRecyclingConfig(): Promise<RawMediaManagement> {
    const config = await this.client.getJson<RawMediaManagement>('/config/mediamanagement')
    if (!config.recycleBin?.trim()) throw new RecycleBinOffError()
    return config
  }
}

function toImportedFile(file: RawImportedFile, series: RawSeries, allEpisodes: RawEpisode[]): ImportedFile {
  const episodes = allEpisodes.filter(({ episodeFileId }) => episodeFileId === file.id)
  return {
    id: file.id,
    seriesId: series.id,
    seriesTitle: series.title,
    path: file.path,
    release: file.sceneName || basename(file.path),
    // An empty string is a file without tracks; a missing one is a file Sonarr has not read.
    subtitles: file.mediaInfo?.subtitles?.split('/').filter((language) => language !== '') ?? null,
    episodes: episodes.map(({ id, seasonNumber, episodeNumber }) => ({ id, seasonNumber, episodeNumber })),
    monitored: series.monitored === true && episodes.every(({ monitored }) => monitored),
  }
}
