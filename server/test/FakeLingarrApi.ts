import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface FakeLingarrShow {
  id: number
  sonarrId: number
  title: string
  includeInTranslation: boolean
}

export interface FakeLingarrOptions {
  shows?: FakeLingarrShow[]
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
 * Local stand-in for Lingarr's media API: title search, paging and the include flag of a show.
 * @example const lingarr = await FakeLingarrApi.start({ shows: [{ id: 7, sonarrId: 1, title: 'The Wire', includeInTranslation: false }] })
 */
export class FakeLingarrApi {
  readonly requests: RecordedLingarrRequest[] = []
  private shows: FakeLingarrShow[]

  private constructor(private readonly server: Server, private readonly options: FakeLingarrOptions) {
    this.shows = options.shows ?? []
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
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
  }

  private route(call: string, query: URLSearchParams, body: unknown): unknown {
    if (call === 'GET /api/media/shows') return this.page(query)
    if (call === 'POST /api/media/include') return this.include(body as { mediaType: string; id: number; include: boolean })
    return undefined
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
