import type { MangasConfig } from '../config.js'
import { describeFetchFailure } from '../describeFetchFailure.js'
import { TtlCache } from '../ttlCache.js'

/** One row of manager-mangas' `GET /mangas/adm/:idManga/blocked-chapters`. */
export interface RawBlockedChapter {
  idBlockedChapter: number
  idMangaConnector: number
  idPlugin: string
  idChapterPlugin: string
  /** NUMERIC column, e.g. "177.0000". */
  volume: string
  reason: string | null
  /** When it was blocked. */
  createdAt: string
}

export interface BlockedChapter extends RawBlockedChapter {
  idManga: number
  mangaTitle: string
}

/** What the pendencies need from manager-mangas; the fake in server/test implements it too. */
export interface BlockedChaptersGateway {
  /** Every blocked chapter, old ones included. Rejects when any manga cannot be read, so a count is never partial. */
  listBlocked(): Promise<BlockedChapter[]>
}

/** Any manager-mangas failure, with a message safe to return to the browser. */
export class MangasGatewayError extends Error {}

export const MANGAS_TIMEOUT_MS = 10000
/** There is one request per manga, so they go a few at a time. */
export const MAX_PARALLEL_READS = 5
/** The menu counter asks every 5 min, and each read costs one request per manga. */
export const BLOCKED_MAX_AGE_MS = 10 * 60 * 1000

const MANGAS_PATH = '/mangas/adm'

interface RawManga {
  idManga: number
  title: string
}

/**
 * manager-mangas over native fetch; it only lists blocked chapters by manga.
 * @example await new FetchBlockedChaptersGateway(config.mangas).listBlocked()
 */
export class FetchBlockedChaptersGateway implements BlockedChaptersGateway {
  private readonly cache: TtlCache<BlockedChapter[]>

  constructor(
    private readonly config: MangasConfig,
    now: () => number = Date.now,
  ) {
    this.cache = new TtlCache(now)
  }

  listBlocked(): Promise<BlockedChapter[]> {
    return this.cache.get('blocked', () => this.readAll(), () => BLOCKED_MAX_AGE_MS)
  }

  private async readAll(): Promise<BlockedChapter[]> {
    const mangas = await this.getJson<RawManga[]>(MANGAS_PATH)
    const blocked: BlockedChapter[] = []
    for (let start = 0; start < mangas.length; start += MAX_PARALLEL_READS) {
      const batch = mangas.slice(start, start + MAX_PARALLEL_READS)
      // nosemgrep: own-await-in-loop — one batch at a time on purpose, to limit the open requests
      blocked.push(...(await Promise.all(batch.map((manga) => this.readManga(manga)))).flat())
    }
    return blocked
  }

  private async readManga({ idManga, title }: RawManga): Promise<BlockedChapter[]> {
    const chapters = await this.getJson<RawBlockedChapter[]>(`${MANGAS_PATH}/${idManga}/blocked-chapters`)
    return chapters.map((chapter) => ({ ...chapter, idManga, mangaTitle: title }))
  }

  private async getJson<T>(path: string): Promise<T> {
    const res = await this.fetchOrFail(path)
    if (!res.ok) throw this.unavailable(`HTTP ${res.status} em ${path}`)
    try {
      return (await res.json()) as T
    } catch {
      throw this.unavailable(`resposta não é JSON em ${path}`)
    }
  }

  private async fetchOrFail(path: string): Promise<Response> {
    try {
      return await fetch(`${this.config.url.replace(/\/$/, '')}${path}`, { signal: AbortSignal.timeout(MANGAS_TIMEOUT_MS) })
    } catch (error: unknown) {
      throw this.unavailable(`${describeFetchFailure(error)} em ${path}`)
    }
  }

  private unavailable(reason: string): MangasGatewayError {
    return new MangasGatewayError(`manager-mangas indisponível em ${this.config.url}: ${reason}`)
  }
}
