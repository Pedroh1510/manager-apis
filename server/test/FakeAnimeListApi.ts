import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { ANIME_LIST_FIXTURE } from './animeListFixture.js'

/**
 * Local stand-in for the raw GitHub file; counts downloads. Change `body` or `status` between requests.
 * @example const api = await FakeAnimeListApi.start(); api.status = 503
 */
export class FakeAnimeListApi {
  downloads = 0
  status = 200
  body: string = JSON.stringify(ANIME_LIST_FIXTURE)

  private constructor(private readonly server: Server) {}

  static async start(): Promise<FakeAnimeListApi> {
    // Requests only arrive after listen(), when `fake` is already initialised.
    const server = createServer((_req, res) => {
      fake.downloads += 1
      res.writeHead(fake.status, { 'Content-Type': 'text/plain; charset=utf-8' }).end(fake.body)
    })
    const fake = new FakeAnimeListApi(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return fake
  }

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/anime-list-mini.json`
  }

  close(): Promise<void> {
    this.server.closeAllConnections()
    return new Promise((resolve) => this.server.close(() => resolve()))
  }
}
