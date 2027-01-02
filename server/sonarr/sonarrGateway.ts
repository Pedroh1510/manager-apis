import { isAbsolute, relative } from 'node:path'
import type { SonarrConfig } from '../config.js'
import {
  buildImportFile,
  describeSource,
  importModeOf,
  toCommandState,
  toImportCandidate,
  toStuckDownloads,
  type CommandStatus,
  type DeclaredMedia,
  type ImportCandidate,
  type ImportChoice,
  type ImportSource,
  type RawCommand,
  type RawImportCandidate,
  type RawQuality,
  type RawQueueRecord,
  type StuckDownload,
} from './manualImport.js'
import { toCalendarItems, type CalendarItem, type CalendarWindow, type RawCalendarEpisode } from './calendarEpisodes.js'
import { selectFiles, type FilesToDelete } from './episodeFiles.js'
import {
  MISSING_PAGE_SIZE, MISSING_SCAN_PAGE_SIZE, needsEveryMissing, toFilteredMissingPage, toMissingPage,
  type MissingOptions, type MissingPage, type RawMissingEpisode, type RawMissingPage,
} from './missingEpisodes.js'
import { orderReleases, toReleaseSummary, type RawRelease, type ReleaseQuery, type ReleaseSummary } from './releases.js'
import { isWholeSeasonMissing, seasonsFullyAsked, type SeasonSearch } from './seasonSearches.js'
import {
  buildSeriesDetail,
  toLibrarySeries,
  toSeriesSummary,
  type LibrarySeries,
  type RawEpisode,
  type RawEpisodeFile,
  type RawSeries,
  type SeriesDetail,
  type SeriesSummary,
} from './seriesDetail.js'
import { toSeriesNumbering, type RawNumberedEpisode, type RawNumberedSeries, type SeriesNumbering } from './seriesNumbering.js'
import { toEpisodeDownloads, type EpisodeDownload } from './seriesQueue.js'
import { SONARR_TIMEOUT_MS, SonarrClient, SonarrGatewayError } from './sonarrClient.js'
import { TtlCache } from '../ttlCache.js'
import {
  LOOKUP_TTL_MS,
  buildAddSeriesBody,
  lookupCacheKey,
  toLookupResult,
  type AddOptions,
  type AddSeriesInput,
  type RawLookupSeries,
  type SeriesLookupResult,
} from './seriesLookup.js'
import type { QualityProfile, SeriesProfile, SeriesProfileName } from './seriesProfile.js'

export { SONARR_TIMEOUT_MS, SonarrGatewayError }

export interface SonarrHealthItem {
  type: string
  message: string
}

export interface SonarrStatusInfo {
  version: string
  health: SonarrHealthItem[]
  queueCount: number
  rootFolders: { path: string; freeSpace: number }[]
}

export interface SonarrPoster {
  contentType: string
  bytes: ArrayBuffer
}

/** What the routes need from Sonarr; the fake in server/test implements it too. */
export interface SonarrGateway {
  readStatus(): Promise<SonarrStatusInfo>
  listSeries(): Promise<SeriesSummary[]>
  /** The whole library with titles and seasons, to match other catalogues against it. */
  listLibrary(): Promise<LibrarySeries[]>
  getSeriesDetail(seriesId: number): Promise<SeriesDetail>
  /** How Sonarr numbers the episodes, to tie them to another catalogue. */
  getSeriesNumbering(seriesId: number): Promise<SeriesNumbering>
  /** The episodes of the series in the download queue; failed downloads are left out. */
  listSeriesDownloads(seriesId: number): Promise<EpisodeDownload[]>
  getPoster(seriesId: number): Promise<SonarrPoster>
  readSeriesProfile(seriesId: number): Promise<SeriesProfile>
  /** The quality profile of the whole library at once. */
  listSeriesProfiles(): Promise<SeriesProfileName[]>
  /** Only the quality profile changes: no search starts and no file is touched. */
  setSeriesProfile(seriesId: number, profileId: number): Promise<void>
  setEpisodesMonitored(episodeIds: number[], monitored: boolean): Promise<void>
  setSeasonMonitored(seriesId: number, seasonNumber: number, monitored: boolean): Promise<void>
  searchEpisode(episodeId: number): Promise<void>
  searchSeason(seriesId: number, seasonNumber: number): Promise<void>
  listReleases(query: ReleaseQuery): Promise<ReleaseSummary[]>
  grabRelease(guid: string, indexerId: number): Promise<void>
  /** Answers may be up to `LOOKUP_TTL_MS` old, but never older than this gateway's last add or delete. */
  lookupSeries(term: string): Promise<SeriesLookupResult[]>
  readAddOptions(): Promise<AddOptions>
  /** Resolves to the id Sonarr gave the new series. */
  addSeries(input: AddSeriesInput): Promise<number>
  /** Newest air date first, unless the options say otherwise. */
  listMissing(page: number, options?: MissingOptions): Promise<MissingPage>
  /** A season that is missing as a whole is searched as a season, since Sonarr only accepts season packs there. */
  searchEpisodes(episodeIds: number[]): Promise<void>
  /** Sonarr itself searches by season here whenever a season misses more than one episode. */
  searchAllMissing(): Promise<void>
  listStuckDownloads(): Promise<StuckDownload[]>
  listImportFiles(source: ImportSource): Promise<ImportCandidate[]>
  /** Resolves to the id of the queued ManualImport command. */
  startManualImport(source: ImportSource, files: ImportChoice[]): Promise<number>
  readCommand(commandId: number): Promise<CommandStatus>
  listCalendar(window: CalendarWindow): Promise<CalendarItem[]>
  /** Unless `keepMonitored`, the episodes of the deleted file stop being monitored, so Sonarr does not fetch them again. */
  deleteEpisodeFile(episodeId: number, keepMonitored: boolean): Promise<void>
  /** Same rule as `deleteEpisodeFile`, for every file of the season. */
  deleteSeasonFiles(seriesId: number, seasonNumber: number, keepMonitored: boolean): Promise<void>
  /** Removes the series and its files, and keeps import lists from adding it back. */
  deleteSeries(seriesId: number): Promise<void>
}

/** Sonarr answered 404 for a series id (404). */
export class SonarrNotFoundError extends Error {
  constructor(readonly seriesId: number) {
    super(`série ${seriesId} não encontrada no Sonarr`)
  }
}

/** The series exists but has no such season (404). */
export class SonarrSeasonNotFoundError extends Error {
  constructor(seriesId: number, seasonNumber: number) {
    super(`temporada ${seasonNumber} não encontrada na série ${seriesId}`)
  }
}

/** Sonarr answered 404 for an episode id (404). */
export class SonarrEpisodeNotFoundError extends Error {
  constructor(episodeId: number) {
    super(`episódio ${episodeId} não encontrado no Sonarr`)
  }
}

/** Nothing to delete: the file is already gone or never existed (404). */
export class SonarrNoFilesError extends Error {
  constructor(subject: string) {
    super(`${subject} não tem arquivo para apagar`)
  }
}

/** Sonarr forgot the release: it only caches the last interactive search for ~30 min (404). */
export class SonarrReleaseExpiredError extends Error {
  constructor() {
    super('release não está mais no cache do Sonarr: refaça a busca interativa')
  }
}

/** The tvdb id is unknown to Sonarr's lookup, so there is nothing to add (404). */
export class SonarrLookupNotFoundError extends Error {
  constructor(tvdbId: number) {
    super(`série tvdb ${tvdbId} não encontrada no Sonarr`)
  }
}

/** Sonarr's SeriesExistsValidator refused the add (409). */
export class SonarrSeriesExistsError extends Error {
  constructor(tvdbId: number) {
    super(`série ${tvdbId} já está na biblioteca`)
  }
}

/** Sonarr refused the add for a reason the admin can fix, e.g. a bad root folder (422). */
export class SonarrRejectedError extends Error {
  constructor(messages: string[]) {
    super(`Sonarr recusou: ${messages.join('; ')}`)
  }
}

interface SonarrValidationFailure {
  errorCode?: string
  errorMessage?: string
}

const SERIES_EXISTS_CODE = 'SeriesExistsValidator'

/** Turns Sonarr's 400 validation list into the error the routes map (door 2). */
function toAddSeriesError(tvdbId: number, failures: unknown): Error {
  const list: SonarrValidationFailure[] = Array.isArray(failures) ? failures : []
  if (list.some((failure) => failure.errorCode === SERIES_EXISTS_CODE)) return new SonarrSeriesExistsError(tvdbId)
  return new SonarrRejectedError(list.map((failure) => failure.errorMessage ?? JSON.stringify(failure)))
}

/** A requested file is not among the source's import candidates, or lies outside the upload folder (404). */
export class SonarrImportFileNotFoundError extends Error {
  constructor(source: ImportSource, path: string) {
    super(`arquivo não encontrado ${describeSource(source)}: ${path}`)
  }
}

/** Sonarr no longer knows the command, e.g. after a restart (404). */
export class SonarrCommandNotFoundError extends Error {
  constructor(commandId: number) {
    super(`comando ${commandId} não encontrado no Sonarr`)
  }
}

const QUEUE_PAGE_SIZE = 200

function manualImportParams(source: ImportSource): URLSearchParams {
  if (source.kind === 'download') return new URLSearchParams({ downloadId: source.downloadId, filterExistingFiles: 'true' })
  // Never with seriesId: Sonarr then ignores `folder` and lists the series folder (decision K2).
  return new URLSearchParams({ folder: source.folder, filterExistingFiles: 'true' })
}

/** A folder import may only touch files under that folder, whatever Sonarr would accept. */
function isInsideSource(source: ImportSource, path: string): boolean {
  if (source.kind === 'download') return true
  const relativePath = relative(source.folder, path)
  return relativePath !== '' && !relativePath.startsWith('..') && !isAbsolute(relativePath)
}

export const SONARR_RELEASE_TIMEOUT_MS = 90000
/** Just under the 300s after which Node's fetch gives up waiting for headers by itself. */
export const SONARR_DELETE_TIMEOUT_MS = 280000

type Clock = () => Date

/**
 * Sonarr API v3 over native fetch: the key goes in `X-Api-Key`, never in the URL.
 * @example const series = await new FetchSonarrGateway(config.sonarr).listSeries()
 */
export class FetchSonarrGateway implements SonarrGateway {
  private readonly lookups = new TtlCache<SeriesLookupResult[]>(() => this.now().getTime())

  private readonly client: SonarrClient

  constructor(
    config: SonarrConfig,
    readonly timeoutMs = SONARR_TIMEOUT_MS,
    private readonly now: Clock = () => new Date(),
    /** Interactive search queries every indexer live, so it gets its own, longer budget. */
    readonly releaseTimeoutMs = SONARR_RELEASE_TIMEOUT_MS,
    /** Sonarr answers only after moving the files, a full copy when the recycle bin is on another disk. */
    readonly deleteTimeoutMs = SONARR_DELETE_TIMEOUT_MS,
  ) {
    this.client = new SonarrClient(config, timeoutMs)
  }

  async readStatus(): Promise<SonarrStatusInfo> {
    const [system, health, queue, rootFolders] = await Promise.all([
      this.client.getJson<{ version: string }>('/system/status'),
      this.client.getJson<SonarrHealthItem[]>('/health'),
      this.client.getJson<{ totalCount: number }>('/queue/status'),
      this.client.getJson<{ path: string; freeSpace: number }[]>('/rootfolder'),
    ])
    return {
      version: system.version,
      health: health.map(({ type, message }) => ({ type, message })),
      queueCount: queue.totalCount,
      rootFolders: rootFolders.map(({ path, freeSpace }) => ({ path, freeSpace })),
    }
  }

  async listSeries(): Promise<SeriesSummary[]> {
    const series = await this.client.getJson<RawSeries[]>('/series')
    return [...series].sort((a, b) => a.sortTitle.localeCompare(b.sortTitle)).map(toSeriesSummary)
  }

  async listLibrary(): Promise<LibrarySeries[]> {
    return (await this.client.getJson<RawSeries[]>('/series')).map(toLibrarySeries)
  }

  async getSeriesDetail(seriesId: number): Promise<SeriesDetail> {
    const notFound = () => new SonarrNotFoundError(seriesId)
    const [series, episodes, files] = await Promise.all([
      this.client.getJson<RawSeries>(`/series/${seriesId}`, { notFound }),
      this.client.getJson<RawEpisode[]>(`/episode?seriesId=${seriesId}`, { notFound }),
      this.client.getJson<RawEpisodeFile[]>(`/episodefile?seriesId=${seriesId}`, { notFound }),
    ])
    return buildSeriesDetail(series, episodes, files, this.now())
  }

  async getSeriesNumbering(seriesId: number): Promise<SeriesNumbering> {
    const notFound = () => new SonarrNotFoundError(seriesId)
    const [series, episodes] = await Promise.all([
      this.client.getJson<RawNumberedSeries>(`/series/${seriesId}`, { notFound }),
      this.client.getJson<RawNumberedEpisode[]>(`/episode?seriesId=${seriesId}`, { notFound }),
    ])
    return toSeriesNumbering(series, episodes, this.now())
  }

  async listSeriesDownloads(seriesId: number): Promise<EpisodeDownload[]> {
    // Not /queue: that one is paged, and this answers the whole queue of one series.
    return toEpisodeDownloads(await this.client.getJson<RawQueueRecord[]>(`/queue/details?seriesId=${seriesId}`))
  }

  async getPoster(seriesId: number): Promise<SonarrPoster> {
    const res = await this.client.request(`/mediacover/${seriesId}/poster-500.jpg`, { notFound: () => new SonarrNotFoundError(seriesId) })
    return { contentType: res.headers.get('content-type') ?? 'image/jpeg', bytes: await res.arrayBuffer() }
  }

  async readSeriesProfile(seriesId: number): Promise<SeriesProfile> {
    const [series, profiles] = await Promise.all([
      this.client.getJson<RawSeries & { qualityProfileId: number }>(`/series/${seriesId}`, { notFound: () => new SonarrNotFoundError(seriesId) }),
      this.listQualityProfiles(),
    ])
    return { title: series.title, profileId: series.qualityProfileId, profiles }
  }

  async listSeriesProfiles(): Promise<SeriesProfileName[]> {
    const [series, profiles] = await Promise.all([this.client.getJson<(RawSeries & { qualityProfileId: number })[]>('/series'), this.listQualityProfiles()])
    const names = new Map(profiles.map(({ id, name }) => [id, name]))
    return series.map(({ id, qualityProfileId }) => ({ seriesId: id, profileName: names.get(qualityProfileId) ?? `id ${qualityProfileId}` }))
  }

  async setSeriesProfile(seriesId: number, profileId: number): Promise<void> {
    const notFound = () => new SonarrNotFoundError(seriesId)
    // Sonarr's PUT /series replaces the whole resource, so everything else goes back unchanged.
    const series = await this.client.getJson<Record<string, unknown>>(`/series/${seriesId}`, { notFound })
    await this.client.request(`/series/${seriesId}`, { method: 'PUT', body: { ...series, qualityProfileId: profileId }, notFound })
  }

  async setEpisodesMonitored(episodeIds: number[], monitored: boolean): Promise<void> {
    await this.client.request('/episode/monitor', { method: 'PUT', body: { episodeIds, monitored } })
  }

  /** Same as the Sonarr UI: the season flag (future episodes) and every existing episode of it. */
  async setSeasonMonitored(seriesId: number, seasonNumber: number, monitored: boolean): Promise<void> {
    const notFound = () => new SonarrNotFoundError(seriesId)
    const series = await this.client.getJson<RawSeries & Record<string, unknown>>(`/series/${seriesId}`, { notFound })
    if (!series.seasons.some((season) => season.seasonNumber === seasonNumber)) {
      throw new SonarrSeasonNotFoundError(seriesId, seasonNumber)
    }
    // Sonarr's PUT /series replaces the whole resource, so everything else goes back unchanged.
    const seasons = series.seasons.map((season) => (season.seasonNumber === seasonNumber ? { ...season, monitored } : season))
    await this.client.request(`/series/${seriesId}`, { method: 'PUT', body: { ...series, seasons }, notFound })
    const episodes = await this.client.getJson<RawEpisode[]>(`/episode?seriesId=${seriesId}`, { notFound })
    const episodeIds = episodes.filter((episode) => episode.seasonNumber === seasonNumber).map((episode) => episode.id)
    if (episodeIds.length) await this.setEpisodesMonitored(episodeIds, monitored)
  }

  async searchEpisode(episodeId: number): Promise<void> {
    await this.sendEpisodeSearch([episodeId])
  }

  async searchSeason(seriesId: number, seasonNumber: number): Promise<void> {
    await this.client.request('/command', { method: 'POST', body: { name: 'SeasonSearch', seriesId, seasonNumber } })
  }

  async listReleases(query: ReleaseQuery): Promise<ReleaseSummary[]> {
    const params = new URLSearchParams(Object.entries(query).map(([key, value]): [string, string] => [key, String(value)]))
    const releases = await this.client.getJson<RawRelease[]>(`/release?${params}`, { timeoutMs: this.releaseTimeoutMs })
    return orderReleases(releases.map(toReleaseSummary))
  }

  async grabRelease(guid: string, indexerId: number): Promise<void> {
    await this.client.request('/release', { method: 'POST', body: { guid, indexerId }, notFound: () => new SonarrReleaseExpiredError() })
  }

  lookupSeries(term: string): Promise<SeriesLookupResult[]> {
    return this.lookups.get(lookupCacheKey(term), () => this.fetchLookup(term), () => LOOKUP_TTL_MS)
  }

  private async fetchLookup(term: string): Promise<SeriesLookupResult[]> {
    const series = await this.client.getJson<RawLookupSeries[]>(`/series/lookup?${new URLSearchParams({ term })}`)
    return series.map(toLookupResult)
  }

  async readAddOptions(): Promise<AddOptions> {
    const [profiles, rootFolders] = await Promise.all([
      this.listQualityProfiles(),
      this.client.getJson<{ path: string; freeSpace: number }[]>('/rootfolder'),
    ])
    return {
      qualityProfiles: profiles,
      rootFolders: rootFolders.map(({ path, freeSpace }) => ({ path, freeSpace })),
    }
  }

  async addSeries(input: AddSeriesInput): Promise<number> {
    const [series] = await this.client.getJson<RawLookupSeries[]>(`/series/lookup?${new URLSearchParams({ term: `tvdb:${input.tvdbId}` })}`)
    if (!series) throw new SonarrLookupNotFoundError(input.tvdbId)
    const badRequest = (failures: unknown) => toAddSeriesError(input.tvdbId, failures)
    try {
      const res = await this.client.request('/series', { method: 'POST', body: buildAddSeriesBody(series, input), badRequest })
      return ((await res.json()) as { id: number }).id
    } finally {
      // Even on failure: a timeout may have added it, and a duplicate means the cached answer was wrong.
      this.lookups.clear()
    }
  }

  async listMissing(page: number, options: MissingOptions = {}): Promise<MissingPage> {
    const [missing, queuedIds] = await Promise.all([
      needsEveryMissing(options) ? this.readAllMissing() : this.readMissing(page, MISSING_PAGE_SIZE),
      this.readQueuedEpisodeIds(),
    ])
    const context = { queuedIds, now: this.now() }
    return Array.isArray(missing) ? toFilteredMissingPage(missing, page, options, context) : toMissingPage(missing, context)
  }

  /** Without a series, `/queue/details` answers the whole queue, not paged. */
  private async readQueuedEpisodeIds(): Promise<ReadonlySet<number>> {
    const queue = await this.client.getJson<RawQueueRecord[]>('/queue/details')
    return new Set(queue.flatMap(({ episodeId }) => (episodeId === undefined ? [] : [episodeId])))
  }

  private async readAllMissing(): Promise<RawMissingEpisode[]> {
    const first = await this.readMissing(1, MISSING_SCAN_PAGE_SIZE)
    const otherPages = Math.max(0, Math.ceil(first.totalRecords / MISSING_SCAN_PAGE_SIZE) - 1)
    const others = await Promise.all(Array.from({ length: otherPages }, (_, index) => this.readMissing(index + 2, MISSING_SCAN_PAGE_SIZE)))
    return [first, ...others].flatMap((page) => page.records)
  }

  private readMissing(page: number, pageSize: number): Promise<RawMissingPage> {
    const params = new URLSearchParams({
      page: String(page), pageSize: String(pageSize), includeSeries: 'true', monitored: 'true',
      sortKey: 'airDateUtc', sortDirection: 'descending',
    })
    return this.client.getJson<RawMissingPage>(`/wanted/missing?${params}`)
  }

  async searchEpisodes(episodeIds: number[]): Promise<void> {
    const seasons = await this.findMissingSeasons(episodeIds)
    const coveredIds = new Set(seasons.flatMap((season) => season.episodeIds))
    const otherIds = episodeIds.filter((id) => !coveredIds.has(id))
    for (const { seriesId, seasonNumber } of seasons) await this.searchSeason(seriesId, seasonNumber)
    if (otherIds.length) await this.sendEpisodeSearch(otherIds)
  }

  /** One series at a time: a broad name filter can cover many, and Sonarr answers each in full. */
  private async findMissingSeasons(episodeIds: number[]): Promise<SeasonSearch[]> {
    const candidates = seasonsFullyAsked(episodeIds, await this.readAllMissing())
    const found: SeasonSearch[] = []
    for (const seriesId of new Set(candidates.map((season) => season.seriesId))) {
      const episodes = await this.client.getJson<RawEpisode[]>(`/episode?seriesId=${seriesId}`)
      found.push(...candidates.filter((season) => season.seriesId === seriesId && isWholeSeasonMissing(episodes, season.seasonNumber, this.now())))
    }
    return found
  }

  private async sendEpisodeSearch(episodeIds: number[]): Promise<void> {
    await this.client.request('/command', { method: 'POST', body: { name: 'EpisodeSearch', episodeIds } })
  }

  async searchAllMissing(): Promise<void> {
    await this.client.request('/command', { method: 'POST', body: { name: 'MissingEpisodeSearch', monitored: true } })
  }

  async listStuckDownloads(): Promise<StuckDownload[]> {
    const params = new URLSearchParams({ page: '1', pageSize: String(QUEUE_PAGE_SIZE), includeSeries: 'true' })
    const queue = await this.client.getJson<{ records: RawQueueRecord[] }>(`/queue?${params}`)
    return toStuckDownloads(queue.records)
  }

  async listImportFiles(source: ImportSource): Promise<ImportCandidate[]> {
    return (await this.readImportCandidates(source)).map(toImportCandidate)
  }

  async startManualImport(source: ImportSource, files: ImportChoice[]): Promise<number> {
    const candidates = await this.readImportCandidates(source)
    const importFiles = await Promise.all(files.map(async (choice) => {
      const candidate = isInsideSource(source, choice.path) ? candidates.find((item) => item.path === choice.path) : undefined
      if (!candidate) throw new SonarrImportFileNotFoundError(source, choice.path)
      return buildImportFile(candidate, choice, source, choice.declared && await this.readDeclaredMedia(choice.declared))
    }))
    const body = { name: 'ManualImport', importMode: importModeOf(source), files: importFiles }
    const res = await this.client.request('/command', { method: 'POST', body })
    return ((await res.json()) as { id: number }).id
  }

  /** Asked by name, since the ids belong to Sonarr. */
  private async readDeclaredMedia(declared: { quality: string; language: string }): Promise<DeclaredMedia> {
    const [definitions, languages] = await Promise.all([
      this.client.getJson<{ quality: RawQuality }[]>('/qualitydefinition'),
      this.client.getJson<DeclaredMedia['language'][]>('/language'),
    ])
    const quality = definitions.find((definition) => definition.quality.name === declared.quality)?.quality
    const language = languages.find(({ name }) => name === declared.language)
    if (!quality || !language) throw new SonarrGatewayError(`Sonarr não conhece a qualidade ${declared.quality} ou o idioma ${declared.language}`)
    return { quality, language: { id: language.id, name: language.name } }
  }

  async readCommand(commandId: number): Promise<CommandStatus> {
    const command = await this.client.getJson<RawCommand>(`/command/${commandId}`, { notFound: () => new SonarrCommandNotFoundError(commandId) })
    return toCommandState(command)
  }

  async listCalendar(window: CalendarWindow): Promise<CalendarItem[]> {
    const params = new URLSearchParams({ start: window.start, end: window.end, unmonitored: String(window.unmonitored), includeSeries: 'true' })
    return toCalendarItems(await this.client.getJson<RawCalendarEpisode[]>(`/calendar?${params}`), this.now())
  }

  async deleteEpisodeFile(episodeId: number, keepMonitored: boolean): Promise<void> {
    const subject = `episódio ${episodeId}`
    const { seriesId } = await this.client.getJson<{ seriesId: number }>(`/episode/${episodeId}`, { notFound: () => new SonarrEpisodeNotFoundError(episodeId) })
    const episodes = await this.client.getJson<RawEpisode[]>(`/episode?seriesId=${seriesId}`)
    const selection = selectFiles(episodes, (episode) => episode.id === episodeId)
    const [fileId] = selection.fileIds
    if (fileId === undefined) throw new SonarrNoFilesError(subject)
    await this.client.request(`/episodefile/${fileId}`, { method: 'DELETE', timeoutMs: this.deleteTimeoutMs, notFound: () => new SonarrNoFilesError(subject) })
    if (!keepMonitored) await this.unmonitorDeleted(selection)
  }

  async deleteSeasonFiles(seriesId: number, seasonNumber: number, keepMonitored: boolean): Promise<void> {
    const episodes = await this.client.getJson<RawEpisode[]>(`/episode?seriesId=${seriesId}`, { notFound: () => new SonarrNotFoundError(seriesId) })
    const selection = selectFiles(episodes, (episode) => episode.seasonNumber === seasonNumber)
    if (!selection.fileIds.length) throw new SonarrNoFilesError(`temporada ${seasonNumber} da série ${seriesId}`)
    await this.client.request('/episodefile/bulk', { method: 'DELETE', body: { episodeFileIds: selection.fileIds }, timeoutMs: this.deleteTimeoutMs })
    if (!keepMonitored) await this.unmonitorDeleted(selection)
  }

  async deleteSeries(seriesId: number): Promise<void> {
    const params = new URLSearchParams({ deleteFiles: 'true', addImportListExclusion: 'true' })
    const notFound = () => new SonarrNotFoundError(seriesId)
    try {
      await this.client.request(`/series/${seriesId}?${params}`, { method: 'DELETE', timeoutMs: this.deleteTimeoutMs, notFound })
    } finally {
      this.lookups.clear()
    }
  }

  /** The files are already gone here, so a failure must not read as "nothing happened". */
  private async unmonitorDeleted({ episodeIds }: FilesToDelete): Promise<void> {
    try {
      await this.setEpisodesMonitored(episodeIds, false)
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new SonarrGatewayError(`arquivos apagados, mas os episódios continuam monitorados: ${reason}`)
    }
  }

  private async listQualityProfiles(): Promise<QualityProfile[]> {
    return (await this.client.getJson<QualityProfile[]>('/qualityprofile')).map(({ id, name }) => ({ id, name }))
  }

  private readImportCandidates(source: ImportSource): Promise<RawImportCandidate[]> {
    return this.client.getJson<RawImportCandidate[]>(`/manualimport?${manualImportParams(source)}`)
  }
}
