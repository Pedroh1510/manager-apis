import { extname } from 'node:path'
import type { LingarrConfig } from '../config.js'
import { describeFetchFailure } from '../describeFetchFailure.js'
import {
  MAX_REQUEST_PAGES,
  REQUEST_PAGE_SIZE,
  TranslationNotFoundError,
  TranslationStateError,
  toActionBody,
  toTranslationRequest,
  toTranslationStatus,
  type RawTranslationRequest,
  type TranslationRequest,
  type TranslationStatus,
} from './translationRequests.js'

/** A Sonarr series as Lingarr can find it: the id decides, the title only narrows the search. */
export interface SeriesRef {
  sonarrId: number
  title: string
}

/** What the routes need from Lingarr; the fake in server/test implements it too. */
export interface LingarrGateway {
  isTranslated(series: SeriesRef): Promise<boolean>
  setTranslated(series: SeriesRef, isTranslated: boolean): Promise<void>
  /** Asks Lingarr to copy the series from Sonarr now; it only queues the job, so they show up some time later. */
  syncShows(): Promise<void>
  /** The translation queue and its history, newest first. */
  listTranslations(): Promise<TranslationRequest[]>
  /** Lingarr episode id -> Sonarr series id, for the whole library. */
  listEpisodeSeries(): Promise<Map<number, number>>
  /** How far a running translation is; Lingarr's REST API has no total or percentage. */
  countTranslatedLines(id: number): Promise<number>
  /** Lingarr queues a copy; the failed request stays in the history. */
  retryTranslation(id: number): Promise<void>
  cancelTranslation(id: number): Promise<void>
  /** Sonarr episode id -> Lingarr episode id, for one series. */
  listSeriesEpisodes(series: SeriesRef): Promise<Map<number, number>>
  /**
   * The video Lingarr has for an episode, without extension; null when it does not have the episode yet.
   * It only changes when Lingarr copies the series again, so after a replacement it is still the old one.
   */
  readEpisodeFileName(series: SeriesRef, sonarrEpisodeId: number): Promise<string | null>
  /** Queues the translation of an English subtitle file; `episodeId` is Lingarr's. */
  translateFile(episodeId: number, subtitlePath: string): Promise<void>
  /**
   * Makes Lingarr extract the embedded subtitles of one episode and translate the English one; `sonarrEpisodeId` is Sonarr's.
   * It only queues the job: the translation request shows up after the extraction, and never when there is no text track.
   */
  extractAndTranslate(series: SeriesRef, sonarrEpisodeId: number): Promise<void>
}

/** Any Lingarr failure, with a message safe to return to the browser (502). */
export class LingarrGatewayError extends Error {}

/** Lingarr copies the series list from Sonarr on a schedule, so a new series takes a while to exist there. */
export class LingarrShowNotFoundError extends Error {
  constructor(title: string) {
    super(`${title} ainda não foi sincronizada no Lingarr`)
  }
}

export const LINGARR_TIMEOUT_MS = 10000
export const LINGARR_PAGE_SIZE = 50

const ACCESS_REFUSED_STATUSES = [401, 403]
const SHOWS_PATH = '/api/media/shows'
const SYNC_SHOWS_PATH = '/api/schedule/job/index/shows'
const INCLUDE_PATH = '/api/media/include'
const TRANSLATIONS_PATH = '/api/translationrequest'
const TRANSLATE_FILE_PATH = '/api/translate/file'
/** The only call of Lingarr 1.5.0 that extracts the subtitles of a single episode; it ignores the include flag. */
const SONARR_WEBHOOK_PATH = '/api/webhook/sonarr'
const SOURCE_LANGUAGE = 'en'
/** Same code as Lingarr's TARGET_LANGUAGES: it names the file, and Jellyfin only matches `.pt.`. */
const TARGET_LANGUAGE = 'pt'
const HTTP_NOT_FOUND = 404

const pathOf = (pathAndQuery: string) => pathAndQuery.split('?')[0]

/** The fields of a Lingarr `Show` this server reads. */
interface RawLingarrShow {
  id: number
  sonarrId: number
  includeInTranslation: boolean
  seasons?: { episodes?: { id: number; sonarrId: number; fileName?: string | null }[] }[]
}

interface RawPage<T> {
  items: T[]
  totalCount: number
}

/**
 * Lingarr's media and translation request APIs over native fetch; it runs without auth on the internal network.
 * @example await new FetchLingarrGateway(config.lingarr).isTranslated({ sonarrId: 1, title: 'The Wire' })
 */
export class FetchLingarrGateway implements LingarrGateway {
  constructor(
    private readonly config: LingarrConfig,
    readonly timeoutMs = LINGARR_TIMEOUT_MS,
  ) {}

  async isTranslated(series: SeriesRef): Promise<boolean> {
    return (await this.findShow(series)).includeInTranslation
  }

  async setTranslated(series: SeriesRef, isTranslated: boolean): Promise<void> {
    const { id } = await this.findShow(series)
    // Lingarr answers 200 with `false` when nothing was saved.
    const isSaved = await this.call<boolean>(INCLUDE_PATH, { mediaType: 'Show', id, include: isTranslated })
    if (isSaved !== true) throw new LingarrGatewayError(`Lingarr não salvou a tradução de ${series.title}`)
  }

  async syncShows(): Promise<void> {
    // Lingarr 1.5.0 ignores the body and answers 200 with none.
    await this.request(SYNC_SHOWS_PATH, {})
  }

  async listTranslations(): Promise<TranslationRequest[]> {
    // By id, because a request created between two pages pushes a known one onto the next page.
    const requests = new Map<number, TranslationRequest>()
    for (let pageNumber = 1; pageNumber <= MAX_REQUEST_PAGES; pageNumber++) {
      const params = new URLSearchParams({ orderBy: 'CreatedAt', pageSize: String(REQUEST_PAGE_SIZE), pageNumber: String(pageNumber) })
      const { items, totalCount } = await this.call<RawPage<RawTranslationRequest>>(`${TRANSLATIONS_PATH}/requests?${params}`)
      for (const item of items) requests.set(item.id, toTranslationRequest(item, this.statusOf(item)))
      if (items.length === 0 || pageNumber * REQUEST_PAGE_SIZE >= totalCount) break
    }
    return [...requests.values()]
  }

  async listEpisodeSeries(): Promise<Map<number, number>> {
    const seriesIds = new Map<number, number>()
    for (let pageNumber = 1; ; pageNumber++) {
      const { items, totalCount } = await this.readShowPage(pageNumber)
      for (const { sonarrId, seasons = [] } of items) {
        for (const episode of seasons.flatMap(({ episodes = [] }) => episodes)) seriesIds.set(episode.id, sonarrId)
      }
      if (items.length === 0 || pageNumber * LINGARR_PAGE_SIZE >= totalCount) return seriesIds
    }
  }

  async countTranslatedLines(id: number): Promise<number> {
    const { lines = [] } = await this.call<{ lines?: unknown[] }>(`${TRANSLATIONS_PATH}/${id}`, undefined, () => new TranslationNotFoundError(id))
    return lines.length
  }

  async retryTranslation(id: number): Promise<void> {
    await this.actOnTranslation(id, 'retry', 'reenviada', ['failed'])
  }

  async cancelTranslation(id: number): Promise<void> {
    await this.actOnTranslation(id, 'cancel', 'cancelada', ['queued', 'translating'])
  }

  async listSeriesEpisodes(series: SeriesRef): Promise<Map<number, number>> {
    const { seasons = [] } = await this.findShow(series)
    return new Map(seasons.flatMap(({ episodes = [] }) => episodes).map(({ id, sonarrId }) => [sonarrId, id]))
  }

  async readEpisodeFileName({ sonarrId, title }: SeriesRef, sonarrEpisodeId: number): Promise<string | null> {
    const show = (await this.searchShows(sonarrId, title)) ?? (await this.searchShows(sonarrId))
    const episodes = (show?.seasons ?? []).flatMap(({ episodes = [] }) => episodes)
    return episodes.find((episode) => episode.sonarrId === sonarrEpisodeId)?.fileName ?? null
  }

  async translateFile(episodeId: number, subtitlePath: string): Promise<void> {
    await this.request(TRANSLATE_FILE_PATH, {
      mediaId: episodeId,
      mediaType: 'Episode',
      subtitlePath,
      subtitleFormat: extname(subtitlePath),
      sourceLanguage: SOURCE_LANGUAGE,
      targetLanguage: TARGET_LANGUAGE,
    })
  }

  async extractAndTranslate({ sonarrId, title }: SeriesRef, sonarrEpisodeId: number): Promise<void> {
    await this.request(SONARR_WEBHOOK_PATH, { eventType: 'Download', series: { id: sonarrId, title }, episodes: [{ id: sonarrEpisodeId }] })
  }

  /** Lingarr would cancel even a finished translation, so the current state is checked first. */
  private async actOnTranslation(id: number, action: string, actionLabel: string, allowed: TranslationStatus[]): Promise<void> {
    const notFound = () => new TranslationNotFoundError(id)
    const request = await this.call<RawTranslationRequest>(`${TRANSLATIONS_PATH}/${id}`, undefined, notFound)
    if (!allowed.includes(this.statusOf(request))) throw new TranslationStateError(request.title, actionLabel)
    // The answer is a plain text sentence, so there is nothing to parse.
    await this.request(`${TRANSLATIONS_PATH}/${action}`, toActionBody(request), notFound)
  }

  private statusOf({ status }: RawTranslationRequest): TranslationStatus {
    const known = toTranslationStatus(status)
    if (!known) throw this.unavailable(`status de tradução desconhecido: "${status}"`)
    return known
  }

  /**
   * Lingarr has no lookup by Sonarr id. Each listed show carries all its episodes, so the title search goes first;
   * the full list covers titles that search misses (renamed since the last sync, accented capitals in SQLite).
   */
  private async findShow(series: SeriesRef): Promise<RawLingarrShow> {
    const show = (await this.searchShows(series.sonarrId, series.title)) ?? (await this.searchShows(series.sonarrId))
    if (!show) throw new LingarrShowNotFoundError(series.title)
    return show
  }

  private async searchShows(sonarrId: number, title?: string): Promise<RawLingarrShow | undefined> {
    for (let pageNumber = 1; ; pageNumber++) {
      const { items, totalCount } = await this.readShowPage(pageNumber, title)
      const show = items.find((item) => item.sonarrId === sonarrId)
      if (show) return show
      if (items.length === 0 || pageNumber * LINGARR_PAGE_SIZE >= totalCount) return undefined
    }
  }

  private readShowPage(pageNumber: number, title?: string): Promise<RawPage<RawLingarrShow>> {
    const params = new URLSearchParams({ orderBy: 'Id', pageSize: String(LINGARR_PAGE_SIZE), pageNumber: String(pageNumber) })
    if (title) params.set('searchQuery', title)
    return this.call<RawPage<RawLingarrShow>>(`${SHOWS_PATH}?${params}`)
  }

  private async call<T>(pathAndQuery: string, body?: object, notFound?: () => Error): Promise<T> {
    const res = await this.request(pathAndQuery, body, notFound)
    try {
      return (await res.json()) as T
    } catch {
      throw this.unavailable(`resposta não é JSON em ${pathOf(pathAndQuery)}`)
    }
  }

  /** POST when there is a body, GET otherwise; `notFound` marks the calls where a 404 is about the id. */
  private async request(pathAndQuery: string, body?: object, notFound?: () => Error): Promise<Response> {
    const path = pathOf(pathAndQuery)
    const res = await this.fetchOrFail(pathAndQuery, path, body)
    if (ACCESS_REFUSED_STATUSES.includes(res.status)) {
      throw new LingarrGatewayError(`Lingarr recusou o acesso (HTTP ${res.status}): conclua o onboarding e desligue a autenticação (AUTH_ENABLED=false)`)
    }
    if (notFound && res.status === HTTP_NOT_FOUND) throw notFound()
    if (!res.ok) throw this.unavailable(`HTTP ${res.status} em ${path}`)
    return res
  }

  private async fetchOrFail(pathAndQuery: string, path: string, body?: object): Promise<Response> {
    try {
      return await fetch(`${this.config.url.replace(/\/$/, '')}${pathAndQuery}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (error: unknown) {
      throw this.unavailable(`${describeFetchFailure(error)} em ${path}`)
    }
  }

  private unavailable(reason: string): LingarrGatewayError {
    return new LingarrGatewayError(`Lingarr indisponível em ${this.config.url}: ${reason}`)
  }
}
