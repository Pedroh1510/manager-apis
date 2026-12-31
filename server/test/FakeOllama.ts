import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface FakeOllamaOptions {
  models?: string[]
  failStatus?: number
  /** The raw body, for an answer that is not Ollama's. */
  body?: string
  delayMs?: number
}

/**
 * Local stand-in for Ollama's `GET /api/tags`.
 * @example const ollama = await FakeOllama.start({ models: ['legendas-ptbr:latest'] })
 */
export class FakeOllama {
  readonly requests: string[] = []

  private constructor(private readonly server: Server) {}

  static async start(options: FakeOllamaOptions = {}): Promise<FakeOllama> {
    const server = createServer((req, res) => {
      fake.requests.push(`${req.method} ${req.url}`)
      const models = (options.models ?? []).map((name) => ({ name, model: name }))
      const answer = () => res.writeHead(options.failStatus ?? 200, { 'Content-Type': 'application/json' }).end(options.body ?? JSON.stringify({ models }))
      setTimeout(answer, options.delayMs ?? 0)
    })
    const fake = new FakeOllama(server)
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
