import { SonarrGatewayError, SonarrNotFoundError, type SonarrGateway, type SonarrPoster, type SonarrStatusInfo } from '../sonarr/sonarrGateway.js'
import type { LibrarySeries, SeriesDetail, SeriesSummary } from '../sonarr/seriesDetail.js'
import type { SeriesNumbering } from '../sonarr/seriesNumbering.js'
import type { EpisodeDownload } from '../sonarr/seriesQueue.js'
import type { ReleaseQuery, ReleaseSummary } from '../sonarr/releases.js'
import type { CommandStatus, ImportCandidate, ImportChoice, ImportSource, StuckDownload } from '../sonarr/manualImport.js'
import type { MissingOptions, MissingPage } from '../sonarr/missingEpisodes.js'
import type { CalendarItem, CalendarWindow } from '../sonarr/calendarEpisodes.js'
import type { AddOptions, AddSeriesInput, SeriesLookupResult } from '../sonarr/seriesLookup.js'
import type { QualityProfile, SeriesProfile, SeriesProfileName } from '../sonarr/seriesProfile.js'

export interface FakeSonarrData {
  status?: SonarrStatusInfo
  series?: SeriesSummary[]
  library?: LibrarySeries[]
  details?: Record<number, SeriesDetail>
  /** seriesId -> its numbering; a function is asked every time, for what an import changes. */
  numberings?: Record<number, SeriesNumbering | (() => SeriesNumbering)>
  /** seriesId -> its episodes in the download queue */
  downloads?: Record<number, EpisodeDownload[]>
  posters?: Record<number, SonarrPoster>
  /** seriesId -> its title and quality profile; setSeriesProfile changes it. */
  seriesProfiles?: Record<number, { title: string; profileId: number }>
  qualityProfiles?: QualityProfile[]
  releases?: ReleaseSummary[]
  lookup?: SeriesLookupResult[]
  addOptions?: AddOptions
  addedSeriesId?: number
  missing?: MissingPage
  calendar?: CalendarItem[]
  stuckDownloads?: StuckDownload[]
  importFiles?: ImportCandidate[]
  importCommandId?: number
  commandStatus?: CommandStatus
  /** Throws this error from readCommand, e.g. a SonarrCommandNotFoundError. */
  readError?: Error
  /** Throws this error from every write, e.g. a SonarrSeasonNotFoundError. */
  writeError?: Error
  failWith?: string
}

/** `D1` for a download, `folder:/uploads` for the upload folder, so call logs stay short. */
const sourceKey = (source: ImportSource) => (source.kind === 'download' ? source.downloadId : `folder:${source.folder}`)

/**
 * In-memory gateway for route tests; unknown ids throw SonarrNotFoundError like the real one.
 * @example new FakeSonarrGateway({ series: [wire] })
 */
export class FakeSonarrGateway implements SonarrGateway {
  readonly calls: string[] = []
  /** Thrown by listReleases while set, e.g. an indexer timeout. */
  releasesError: Error | null = null
  /** Runs during listReleases, for what changes while a slow search is on. */
  onListReleases: () => Promise<void> = async () => {}
  private seriesProfiles: Record<number, { title: string; profileId: number }>

  constructor(private readonly data: FakeSonarrData = {}) {
    this.seriesProfiles = data.seriesProfiles ?? {}
  }

  async readStatus(): Promise<SonarrStatusInfo> {
    this.enter('readStatus')
    return this.data.status ?? { version: '4.0.9.2244', health: [], queueCount: 0, rootFolders: [] }
  }

  async listSeries(): Promise<SeriesSummary[]> {
    this.enter('listSeries')
    return this.data.series ?? []
  }

  async listLibrary(): Promise<LibrarySeries[]> {
    this.enter('listLibrary')
    return this.data.library ?? []
  }

  async getSeriesDetail(seriesId: number): Promise<SeriesDetail> {
    this.enter(`getSeriesDetail:${seriesId}`)
    return this.found(this.data.details?.[seriesId], seriesId)
  }

  async getSeriesNumbering(seriesId: number): Promise<SeriesNumbering> {
    this.enter(`getSeriesNumbering:${seriesId}`)
    const numbering = this.found(this.data.numberings?.[seriesId], seriesId)
    return typeof numbering === 'function' ? numbering() : numbering
  }

  async listSeriesDownloads(seriesId: number): Promise<EpisodeDownload[]> {
    this.enter(`listSeriesDownloads:${seriesId}`)
    return this.data.downloads?.[seriesId] ?? []
  }

  async getPoster(seriesId: number): Promise<SonarrPoster> {
    this.enter(`getPoster:${seriesId}`)
    return this.found(this.data.posters?.[seriesId], seriesId)
  }

  async readSeriesProfile(seriesId: number): Promise<SeriesProfile> {
    this.enter(`readSeriesProfile:${seriesId}`)
    return { ...this.found(this.seriesProfiles[seriesId], seriesId), profiles: this.data.qualityProfiles ?? [] }
  }

  async listSeriesProfiles(): Promise<SeriesProfileName[]> {
    this.enter('listSeriesProfiles')
    return Object.entries(this.seriesProfiles).map(([id, { profileId }]) => ({
      seriesId: Number(id), profileName: this.data.qualityProfiles?.find((profile) => profile.id === profileId)?.name ?? `id ${profileId}`,
    }))
  }

  async setSeriesProfile(seriesId: number, profileId: number): Promise<void> {
    this.write(`setSeriesProfile:${seriesId}:${profileId}`)
    this.seriesProfiles = { ...this.seriesProfiles, [seriesId]: { ...this.found(this.seriesProfiles[seriesId], seriesId), profileId } }
  }

  async setEpisodesMonitored(episodeIds: number[], monitored: boolean): Promise<void> {
    this.write(`setEpisodesMonitored:${JSON.stringify(episodeIds)}:${monitored}`)
  }

  async setSeasonMonitored(seriesId: number, seasonNumber: number, monitored: boolean): Promise<void> {
    this.write(`setSeasonMonitored:${seriesId}:${seasonNumber}:${monitored}`)
  }

  async searchEpisode(episodeId: number): Promise<void> {
    this.write(`searchEpisode:${episodeId}`)
  }

  async searchSeason(seriesId: number, seasonNumber: number): Promise<void> {
    this.write(`searchSeason:${seriesId}:${seasonNumber}`)
  }

  async listReleases(query: ReleaseQuery): Promise<ReleaseSummary[]> {
    this.enter(`listReleases:${JSON.stringify(query)}`)
    if (this.releasesError) throw this.releasesError
    await this.onListReleases()
    return this.data.releases ?? []
  }

  async grabRelease(guid: string, indexerId: number): Promise<void> {
    this.write(`grabRelease:${guid}:${indexerId}`)
  }

  async lookupSeries(term: string): Promise<SeriesLookupResult[]> {
    this.enter(`lookupSeries:${term}`)
    return this.data.lookup ?? []
  }

  async readAddOptions(): Promise<AddOptions> {
    this.enter('readAddOptions')
    return this.data.addOptions ?? { qualityProfiles: [], rootFolders: [] }
  }

  async addSeries(input: AddSeriesInput): Promise<number> {
    this.write(`addSeries:${JSON.stringify(input)}`)
    return this.data.addedSeriesId ?? 1
  }

  async listMissing(page: number, options: MissingOptions = {}): Promise<MissingPage> {
    const asked = JSON.stringify(options)
    this.enter(asked === '{}' ? `listMissing:${page}` : `listMissing:${page}:${asked}`)
    return this.data.missing ?? { page, pageSize: 20, totalRecords: 0, records: [] }
  }

  async searchEpisodes(episodeIds: number[]): Promise<void> {
    this.write(`searchEpisodes:${JSON.stringify(episodeIds)}`)
  }

  async searchAllMissing(): Promise<void> {
    this.write('searchAllMissing')
  }

  async listStuckDownloads(): Promise<StuckDownload[]> {
    this.enter('listStuckDownloads')
    return this.data.stuckDownloads ?? []
  }

  async listImportFiles(source: ImportSource): Promise<ImportCandidate[]> {
    this.enter(`listImportFiles:${sourceKey(source)}`)
    return this.data.importFiles ?? []
  }

  async startManualImport(source: ImportSource, files: ImportChoice[]): Promise<number> {
    this.write(`startManualImport:${sourceKey(source)}:${JSON.stringify(files)}`)
    return this.data.importCommandId ?? 1
  }

  async readCommand(commandId: number): Promise<CommandStatus> {
    this.enter(`readCommand:${commandId}`)
    if (this.data.readError) throw this.data.readError
    return this.data.commandStatus ?? { state: 'completed', message: null }
  }

  async listCalendar(window: CalendarWindow): Promise<CalendarItem[]> {
    this.enter(`listCalendar:${JSON.stringify(window)}`)
    return this.data.calendar ?? []
  }

  async deleteEpisodeFile(episodeId: number, keepMonitored: boolean): Promise<void> {
    this.write(`deleteEpisodeFile:${episodeId}:${keepMonitored}`)
  }

  async deleteSeasonFiles(seriesId: number, seasonNumber: number, keepMonitored: boolean): Promise<void> {
    this.write(`deleteSeasonFiles:${seriesId}:${seasonNumber}:${keepMonitored}`)
  }

  async deleteSeries(seriesId: number): Promise<void> {
    this.write(`deleteSeries:${seriesId}`)
  }

  private write(call: string): void {
    this.enter(call)
    if (this.data.writeError) throw this.data.writeError
  }

  private enter(call: string): void {
    this.calls.push(call)
    if (this.data.failWith) throw new SonarrGatewayError(this.data.failWith)
  }

  private found<T>(value: T | undefined, seriesId: number): T {
    if (value === undefined) throw new SonarrNotFoundError(seriesId)
    return value
  }
}
