import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface FakeLingarrShow {
  id: number
  sonarrId: number
  title: string
  includeInTranslation: boolean
  seasons?: { episodes: { id: number; sonarrId?: number; fileName?: string }[] }[]
}

/** Lingarr omits null fields, so everything a request may lack is optional. */
export interface FakeLingarrRequest {
  id: number
  mediaId?: number
  mediaType: string
  title: string
  sourceLanguage: string
  targetLanguage: string
  subtitleToTranslate?: string
  status: string
  createdAt: string
  updatedAt: string
  completedAt?: string
  errorMessage?: string
  stackTrace?: string
  /** Only the detail of one request carries them, like Lingarr. */
  lines?: { position: number; source: string; target: string }[]
}

/** @example lingarrRequest({ id: 3, status: 'Failed' }) */
export function lingarrRequest(overrides: Partial<FakeLingarrRequest> = {}): FakeLingarrRequest {
  return {
    id: 1, mediaId: 70, mediaType: 'Episode', title: 'Primal - S01E07 - Plague of Madness', sourceLanguage: 'en', targetLanguage: 'pt-BR',
    subtitleToTranslate: '/series/Primal/S01E07.en.srt', status: 'Completed',
    createdAt: '2026-12-29T10:00:00+00:00', updatedAt: '2026-12-29T10:02:00+00:00', ...overrides,
  }
}

export interface FakeLingarrOptions {
  shows?: FakeLingarrShow[]
  translationRequests?: FakeLingarrRequest[]
  /** Answer every request with this status instead of data. */
  failStatus?: number
  /** Answer every request with a body that is not JSON. */
  brokenJson?: boolean
  /** Lingarr answers 200 `false` when it could not save the include. */
  refuseInclude?: boolean
  delayMs?: number
}

export interface RecordedLingarrRequest {
  method: string
  path: string
  query: Record<string, string>
  body: unknown
}

/**
 * Local stand-in for Lingarr's media API (title search, paging, the include flag) and its translation requests.
 * @example const lingarr = await FakeLingarrApi.start({ shows: [{ id: 7, sonarrId: 1, title: 'The Wire', includeInTranslation: false }] })
 */
export class FakeLingarrApi {
  readonly requests: RecordedLingarrRequest[] = []
  private shows: FakeLingarrShow[]
  private translationRequests: FakeLingarrRequest[]

  private constructor(private readonly server: Server, private readonly options: FakeLingarrOptions) {
    this.shows = options.shows ?? []
    this.translationRequests = options.translationRequests ?? []
  }

  static async start(options: FakeLingarrOptions = {}): Promise<FakeLingarrApi> {
    // Requests only arrive after listen(), when `fake` is already initialised.
    const server = createServer((req, res) => void fake.handle(req, res))
    const fake = new FakeLingarrApi(server, options)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return fake
  }

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }

  close(): Promise<void> {
    this.server.closeAllConnections()
    return new Promise((resolve) => this.server.close(() => resolve()))
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://fake')
    const body = await readJsonBody(req)
    this.requests.push({ method: req.method ?? 'GET', path: pathname, query: Object.fromEntries(searchParams), body })
    if (this.options.delayMs) await new Promise((resolve) => setTimeout(resolve, this.options.delayMs))
    if (this.options.failStatus) return void res.writeHead(this.options.failStatus).end('fail')
    if (this.options.brokenJson) return void res.writeHead(200, { 'Content-Type': 'text/html' }).end('<html>')
    const data = this.route(`${req.method} ${pathname}`, searchParams, body)
    if (data === undefined) return void res.writeHead(404).end('Not Found')
    // ASP.NET sends a bare string as text/plain, without quotes.
    if (typeof data === 'string') return void res.writeHead(200, { 'Content-Type': 'text/plain' }).end(data)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
  }

  private route(call: string, query: URLSearchParams, body: unknown): unknown {
    if (call === 'GET /api/media/shows') return this.page(query)
    if (call === 'POST /api/media/include') return this.include(body as { mediaType: string; id: number; include: boolean })
    if (call === 'POST /api/schedule/job/index/shows') return ''
    if (call === 'GET /api/translationrequest/requests') return this.requestPage(query)
    const [, detailId] = /^GET \/api\/translationrequest\/(\d+)$/.exec(call) ?? []
    if (detailId) return this.translationRequests.find(({ id }) => id === Number(detailId))
    if (call === 'POST /api/translate/file') return { jobId: 1 }
    if (call === 'POST /api/webhook/sonarr') return { message: 'Webhook received and queued for processing' }
    if (call === 'POST /api/translationrequest/cancel') return this.cancel(body)
    if (call === 'POST /api/translationrequest/retry') return this.retry(body)
    return undefined
  }

  /** Newest first by default, like Lingarr. */
  private requestPage(query: URLSearchParams): object {
    const pageSize = Number(query.get('pageSize') ?? 20)
    const pageNumber = Number(query.get('pageNumber') ?? 1)
    const newestFirst = [...this.translationRequests].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
    const start = (pageNumber - 1) * pageSize
    return { items: newestFirst.slice(start, start + pageSize).map((request) => ({ ...request, lines: undefined })), totalCount: newestFirst.length, pageNumber, pageSize }
  }

  private cancel(body: unknown): string | undefined {
    const request = this.findPosted(body)
    if (!request) return undefined
    this.translationRequests = this.translationRequests.map((item) => (item.id === request.id ? { ...item, status: 'Cancelled' } : item))
    return `Translation request with id ${request.id} has been cancelled`
  }

  /** Queues a copy and leaves the failed request as it was. */
  private retry(body: unknown): string | undefined {
    const request = this.findPosted(body)
    if (!request) return undefined
    const id = Math.max(...this.translationRequests.map((item) => item.id)) + 1
    this.translationRequests = [...this.translationRequests, { ...request, id, status: 'Pending', createdAt: new Date().toISOString() }]
    return `Translation request with id ${request.id} has been restarted, new job id ${id}`
  }

  /** Only the id is used, but Lingarr's model binding refuses a body without its `required` members. */
  private findPosted(body: unknown): FakeLingarrRequest | undefined {
    const posted = body as Partial<FakeLingarrRequest>
    const isBindable = [posted.title, posted.sourceLanguage, posted.targetLanguage, posted.mediaType, posted.status].every((value) => typeof value === 'string')
    return isBindable ? this.translationRequests.find(({ id }) => id === posted.id) : undefined
  }

  private page(query: URLSearchParams): object {
    const pageSize = Number(query.get('pageSize') ?? 20)
    const pageNumber = Number(query.get('pageNumber') ?? 1)
    const search = (query.get('searchQuery') ?? '').toLowerCase()
    const found = this.shows.filter((show) => asciiLower(show.title).includes(search))
    const start = (pageNumber - 1) * pageSize
    return { items: found.slice(start, start + pageSize), totalCount: found.length, pageNumber, pageSize }
  }

  private include({ mediaType, id, include }: { mediaType: string; id: number; include: boolean }): boolean {
    const isKnown = mediaType === 'Show' && this.shows.some((show) => show.id === id)
    if (!isKnown || this.options.refuseInclude) return false
    this.shows = this.shows.map((show) => (show.id === id ? { ...show, includeInTranslation: include } : show))
    return true
  }
}

/** SQLite's lower() only knows ASCII, so an accented capital never matches Lingarr's title search. */
const asciiLower = (text: string) => text.replace(/[A-Z]/g, (letter) => letter.toLowerCase())

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  if (chunks.length === 0) return undefined
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
