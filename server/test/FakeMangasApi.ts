import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { RawBlockedChapter } from '../mangas/blockedChaptersGateway.js'

export interface FakeMangasData {
  mangas?: { idManga: number; title: string }[]
  /** idManga -> its blocked chapters; a manga left out answers 404. */
  blocked?: Record<number, RawBlockedChapter[]>
  failStatus?: number
  brokenJson?: boolean
}

/**
 * Local stand-in for manager-mangas, enough for the real fetch gateway.
 * @example const mangas = await FakeMangasApi.start({ mangas: [{ idManga: 1, title: 'Bleach' }], blocked: { 1: [] } })
 */
export class FakeMangasApi {
  readonly urls: string[] = []
  /** The most requests that were open at the same time. */
  maxOpen = 0
  private open = 0

  private constructor(private readonly server: Server) {}

  static async start(data: FakeMangasData = {}): Promise<FakeMangasApi> {
    const server = createServer((req, res) => {
      fake.open += 1
      fake.urls.push(req.url ?? '')
      fake.maxOpen = Math.max(fake.maxOpen, fake.open)
      setTimeout(() => {
        fake.open -= 1
        if (data.failStatus) return void res.writeHead(data.failStatus).end('fail')
        if (data.brokenJson) return void res.writeHead(200).end('<html>')
        const answer = answerOf(data, req.url ?? '')
        if (answer === undefined) return void res.writeHead(404).end()
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer))
      }, 5)
    })
    const fake = new FakeMangasApi(server)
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
}

function answerOf({ mangas = [], blocked = {} }: FakeMangasData, url: string): unknown {
  if (url === '/mangas/adm') return mangas
  const idManga = /^\/mangas\/adm\/(\d+)\/blocked-chapters$/.exec(url)?.[1]
  return idManga === undefined ? undefined : blocked[Number(idManga)]
}
