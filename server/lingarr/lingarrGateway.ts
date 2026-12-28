import type { LingarrConfig } from '../config.js'
import { describeFetchFailure } from '../describeFetchFailure.js'

/** A Sonarr series as Lingarr can find it: the id decides, the title only narrows the search. */
export interface SeriesRef {
  sonarrId: number
  title: string
}

/** What the routes need from Lingarr; the fake in server/test implements it too. */
export interface LingarrGateway {
  isTranslated(series: SeriesRef): Promise<boolean>
  setTranslated(series: SeriesRef, isTranslated: boolean): Promise<void>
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
const INCLUDE_PATH = '/api/media/include'

/** The fields of a Lingarr `Show` this server reads. */
interface RawLingarrShow {
  id: number
  sonarrId: number
  includeInTranslation: boolean
}

interface RawShowPage {
  items: RawLingarrShow[]
  totalCount: number
}

/**
 * Lingarr's media API over native fetch; it runs without auth on the internal network.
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
      const params = new URLSearchParams({ orderBy: 'Id', pageSize: String(LINGARR_PAGE_SIZE), pageNumber: String(pageNumber) })
      if (title) params.set('searchQuery', title)
      const { items, totalCount } = await this.call<RawShowPage>(`${SHOWS_PATH}?${params}`)
      const show = items.find((item) => item.sonarrId === sonarrId)
      if (show) return show
      if (items.length === 0 || pageNumber * LINGARR_PAGE_SIZE >= totalCount) return undefined
    }
  }

  /** POST when there is a body, GET otherwise. */
  private async call<T>(pathAndQuery: string, body?: object): Promise<T> {
    const path = pathAndQuery.split('?')[0]
    const res = await this.fetchOrFail(pathAndQuery, path, body)
    if (ACCESS_REFUSED_STATUSES.includes(res.status)) {
      throw new LingarrGatewayError(`Lingarr recusou o acesso (HTTP ${res.status}): conclua o onboarding e desligue a autenticação (AUTH_ENABLED=false)`)
    }
    if (!res.ok) throw this.unavailable(`HTTP ${res.status} em ${path}`)
    try {
      return (await res.json()) as T
    } catch {
      throw this.unavailable(`resposta não é JSON em ${path}`)
    }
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
