import { RecycleBinOffError, type ImportedFile, type ImportedFilesGateway, type RawHistoryRecord } from '../nothingToTranslate/importedFilesGateway.js'
import { SonarrGatewayError } from '../sonarr/sonarrGateway.js'

export interface FakeImportedFilesData {
  files?: (ImportedFile & { importedAt: string })[]
  /** folder -> file names, besides the videos in `files` */
  subtitlesBeside?: string[]
  history?: RawHistoryRecord[]
  isRecycleBinOff?: boolean
  searchesAfterFailure?: boolean
}

type Method = keyof ImportedFilesGateway

/**
 * Sonarr's library with real effects: a recycled file is gone, and a failed grab shows up in the history.
 * @example new FakeImportedFilesGateway({ files: [file], history: [grab, imported] })
 */
export class FakeImportedFilesGateway implements ImportedFilesGateway {
  /** What changed Sonarr, in order. */
  readonly writes: string[] = []
  readonly reads: string[] = []
  /** method -> error message while it is there */
  readonly failures = new Map<Method, string>()
  /** listFilesSince fails for this series only. */
  failSeries: number | null = null
  private readonly recycled = new Set<number>()

  constructor(private readonly data: FakeImportedFilesData = {}) {}

  async listFilesSince(seriesId: number, since: Date): Promise<ImportedFile[]> {
    this.read('listFilesSince', seriesId)
    if (seriesId === this.failSeries) throw new SonarrGatewayError(`série ${seriesId} falhou`)
    return (this.data.files ?? [])
      .filter((file) => file.seriesId === seriesId && !this.recycled.has(file.id) && new Date(file.importedAt) >= since)
  }

  async listFolderOf(path: string): Promise<string[]> {
    this.read('listFolderOf', path)
    return [...(this.data.files ?? []).map((file) => file.path.split('/').at(-1) ?? ''), ...(this.data.subtitlesBeside ?? [])]
  }

  async readSeriesHistory(seriesId: number): Promise<RawHistoryRecord[]> {
    this.read('readSeriesHistory', seriesId)
    return this.data.history ?? []
  }

  async hasFile(fileId: number): Promise<boolean> {
    this.read('hasFile', fileId)
    return !this.recycled.has(fileId) && (this.data.files ?? []).some(({ id }) => id === fileId)
  }

  async assertRecycleBin(): Promise<void> {
    this.read('assertRecycleBin', '')
    if (this.data.isRecycleBinOff) throw new RecycleBinOffError()
  }

  async recycleFile(fileId: number, episodeIds: number[]): Promise<void> {
    this.failIfAsked('recycleFile')
    if (this.data.isRecycleBinOff) throw new RecycleBinOffError()
    this.writes.push(`recycleFile:${fileId}:${JSON.stringify(episodeIds)}`)
    this.recycled.add(fileId)
  }

  async markGrabFailed(grabId: number): Promise<void> {
    this.failIfAsked('markGrabFailed')
    this.writes.push(`markGrabFailed:${grabId}`)
    const grab = this.data.history?.find(({ id }) => id === grabId)
    if (grab) this.data.history?.push({ ...grab, id: grabId + 1000, eventType: 'downloadFailed' })
  }

  async searchesAfterFailure(): Promise<boolean> {
    this.read('searchesAfterFailure', '')
    return this.data.searchesAfterFailure ?? true
  }

  private read(method: Method, argument: number | string): void {
    this.reads.push(`${method}:${argument}`)
    this.failIfAsked(method)
  }

  private failIfAsked(method: Method): void {
    const message = this.failures.get(method)
    if (message) throw new SonarrGatewayError(message)
  }
}
