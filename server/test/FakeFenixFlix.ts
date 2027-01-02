import { createServer, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fakeMp4, type VideoAnswer } from './FakeAnimesFhd.js'

/** In the query of every video link; it must never reach a log or an answer. */
export const FENIX_TOKEN = 'fenix-signed-t0ken'

/** A stream with the shape of the real ones, whose announced resolution is not true. */
export const fenixStream = (language: string, url: string, name = 'FenixFlix Natsu') => ({ name: `${name}\n1080p`, title: `The Duke of Death\n${language}`, url, behaviorHints: { notWebReady: true } })

export interface FakeFenixFlixOptions {
  /** Episodes with a dubbed stream, as `season:episode`; the others only have a subtitled one. All by default. */
  dubbed?: string[]
  video?: Buffer
  /** Takes the place of every addon answer. */
  answerAddon?: VideoAnswer
  answerVideo?: VideoAnswer
}

/**
 * Local stand-in for the FenixFlix addon, its link host (302) and its CDN.
 * @example const fenix = await FakeFenixFlix.start({ dubbed: ['1:1'] })
 */
export class FakeFenixFlix {
  readonly requests: { path: string; headers: IncomingHttpHeaders }[] = []

  private constructor(private readonly server: Server, readonly options: FakeFenixFlixOptions) {}

  static async start(options: FakeFenixFlixOptions = {}): Promise<FakeFenixFlix> {
    const server = createServer((req, res) => fake.handle(req, res))
    const fake = new FakeFenixFlix(server, options)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return fake
  }

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }

  get videoRequests(): number {
    return this.requests.filter(({ path }) => path.startsWith('/cdn/')).length
  }

  close(): Promise<void> {
    this.server.closeAllConnections()
    return new Promise((resolve) => this.server.close(() => resolve()))
  }

  private handle(req: IncomingMessage, res: ServerResponse): void {
    const path = req.url ?? ''
    this.requests.push({ path, headers: req.headers })
    if (path.startsWith('/link')) return void res.writeHead(302, { Location: `/cdn/video.mp4?token=${FENIX_TOKEN}` }).end()
    if (path.startsWith('/cdn/')) return this.sendVideo(req, res)
    if (this.options.answerAddon) return this.options.answerAddon(req, res)
    const episode = /^\/stream\/series\/tt\d+:(\d+:\d+)\.json$/.exec(path)?.[1]
    if (!episode) return void res.writeHead(404).end()
    const link = `${this.url}/link?token=${FENIX_TOKEN}`
    const isDubbed = this.options.dubbed?.includes(episode) ?? true
    const streams = [fenixStream('Legendado', `${link}&sub`), ...(isDubbed ? [fenixStream('🇧🇷 Dublado', link), fenixStream('🇧🇷 Dublado', `${link}&second`, 'FenixFlix Lupin')] : [])]
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ streams }))
  }

  private sendVideo(req: IncomingMessage, res: ServerResponse): void {
    if (this.options.answerVideo) return this.options.answerVideo(req, res)
    const video = this.options.video ?? fakeMp4(64)
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': video.length }).end(video)
  }
}
