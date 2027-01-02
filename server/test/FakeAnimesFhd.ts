import { createServer, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { DestinationPolicy } from '../animesfhd/honestHttp.js'

export const DUKE_ENTRY = 'afhd:1571779894047989'
export const DUKE_SUBTITLED_ENTRY = 'afhd:2026954834283648'
/** The id of the nth episode of Duke of Death in the fixture. */
export const dukeVideoId = (episode: number) => `${DUKE_ENTRY}:${9000 + episode}`

/** The fake listens on 127.0.0.1 without TLS, which the real policy refuses. */
export const LOCAL_POLICY: DestinationPolicy = { protocols: ['http:'], isAddressAllowed: () => true }

export type VideoAnswer = (req: IncomingMessage, res: ServerResponse) => void

export interface FakeAnimesFhdOptions {
  /** Served as the MP4. */
  video?: Buffer
  /** Takes the place of the MP4 answer, e.g. a refusal; it may change during the test. */
  answerVideo?: VideoAnswer
  /** Takes the place of every addon answer. */
  answerAddon?: VideoAnswer
  /** Takes the place of the stream list of every episode. */
  streams?: unknown
}

/** Starts like an MP4 and has no video: enough for what only looks at the download. @example fakeMp4(2000).length // 2000 */
export function fakeMp4(size: number): Buffer {
  const file = Buffer.alloc(size, 1)
  file.writeUInt32BE(16, 0)
  file.write('ftypisom', 4)
  return file
}

/** What the CDN answers to a client that is not its player. */
export const refuseDirectAccess: VideoAnswer = (_req, res) => void res.writeHead(403, { 'Content-Type': 'text/html' }).end('<h1>Acesso negado. (DIRECT_ACCESS)</h1>')

const SEARCH = {
  metas: [
    { id: DUKE_SUBTITLED_ENTRY, type: 'series', name: 'Shinigami Bocchan to Kuro Maid', poster: 'https://image.tmdb.org/x.jpg', releaseInfo: '2021' },
    { id: DUKE_ENTRY, type: 'series', name: 'Shinigami Bocchan to Kuro Maid (Dublado)', poster: 'https://image.tmdb.org/x.jpg', releaseInfo: '2021' },
  ],
}

const META = {
  meta: {
    id: DUKE_ENTRY, type: 'series', name: 'Shinigami Bocchan to Kuro Maid (Dublado)', releaseInfo: '2021',
    videos: Array.from({ length: 36 }, (_, index) => ({ id: dukeVideoId(index + 1), title: `Episódio ${index + 1}`, season: 1, episode: index + 1, released: '2026-10-11T17:33:08.000Z' })),
  },
}

/**
 * Local stand-in for the AnimesFHD addon, its link host (307) and its CDN, with answers shaped like the real ones.
 * @example const site = await FakeAnimesFhd.start({ answerVideo: refuseDirectAccess })
 */
export class FakeAnimesFhd {
  readonly requests: { path: string; headers: IncomingHttpHeaders }[] = []

  private constructor(private readonly server: Server, readonly options: FakeAnimesFhdOptions) {}

  static async start(options: FakeAnimesFhdOptions = {}): Promise<FakeAnimesFhd> {
    const server = createServer((req, res) => fake.handle(req, res))
    const fake = new FakeAnimesFhd(server, options)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return fake
  }

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }

  get addonUrl(): string {
    return `${this.url}/stremio`
  }

  /** How many times the MP4 itself was asked. */
  get videoRequests(): number {
    return this.requests.filter(({ path }) => path.startsWith('/cdn/')).length
  }

  close(): Promise<void> {
    this.server.closeAllConnections()
    return new Promise((resolve) => this.server.close(() => resolve()))
  }

  private handle(req: IncomingMessage, res: ServerResponse): void {
    const path = decodeURIComponent(req.url ?? '')
    this.requests.push({ path, headers: req.headers })
    if (path.startsWith('/link/')) return void res.writeHead(307, { Location: `/cdn/${path.slice('/link/'.length)}` }).end()
    if (path.startsWith('/cdn/')) return this.sendVideo(req, res)
    if (this.options.answerAddon) return this.options.answerAddon(req, res)
    const answer = this.addonAnswer(path)
    if (answer === undefined) return void res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer))
  }

  private sendVideo(req: IncomingMessage, res: ServerResponse): void {
    if (this.options.answerVideo) return this.options.answerVideo(req, res)
    const video = this.options.video ?? fakeMp4(64)
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': video.length }).end(video)
  }

  private addonAnswer(path: string): unknown {
    if (path.startsWith('/stremio/catalog/series/afhd-populares/search=')) return SEARCH
    if (path === `/stremio/meta/series/${DUKE_ENTRY}.json`) return META
    const videoId = /^\/stremio\/stream\/series\/(afhd:\d+:\d+)\.json$/.exec(path)?.[1]
    if (!videoId) return undefined
    return this.options.streams ?? {
      streams: [
        { name: 'AnimesFHD', title: 'Player 1 • Dublado', url: `${this.url}/link/${videoId}?_v=signed-value` },
        { name: 'AnimesFHD', title: 'Player 2 • Dublado', url: `${this.url}/link/second-${videoId}` },
      ],
    }
  }
}
