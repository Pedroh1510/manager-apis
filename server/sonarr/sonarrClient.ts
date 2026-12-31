import type { SonarrConfig } from '../config.js'

/** Any Sonarr failure, with a message safe to return to the browser (502). */
export class SonarrGatewayError extends Error {}

export const SONARR_TIMEOUT_MS = 10000

const HTTP_UNAUTHORIZED = 401
const HTTP_NOT_FOUND = 404
const HTTP_BAD_REQUEST = 400

export interface RequestOptions {
  method?: 'GET' | 'PUT' | 'POST' | 'DELETE'
  body?: unknown
  timeoutMs?: number
  notFound?: () => Error
  /** Marks calls where a 400 carries Sonarr validation errors the admin can act on. */
  badRequest?: (body: unknown) => Error
}

/**
 * The HTTP side of Sonarr's API v3, shared by the gateways: the key goes in `X-Api-Key`, never in the URL.
 * @example await new SonarrClient(config.sonarr).getJson<RawSeries[]>('/series')
 */
export class SonarrClient {
  constructor(private readonly config: SonarrConfig, private readonly timeoutMs = SONARR_TIMEOUT_MS) {}

  async getJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
    return (await (await this.request(path, options)).json()) as T
  }

  /** `notFound` marks calls where a 404 means a missing thing rather than a broken Sonarr. */
  async request(path: string, options: RequestOptions = {}): Promise<Response> {
    const res = await this.fetchOrFail(path, options)
    if (res.ok) return res
    if (res.status === HTTP_UNAUTHORIZED) throw new SonarrGatewayError('Sonarr recusou a API key (SONARR_API_KEY)')
    if (res.status === HTTP_NOT_FOUND && options.notFound) throw options.notFound()
    if (res.status === HTTP_BAD_REQUEST && options.badRequest) throw options.badRequest(await res.json().catch(() => null))
    throw this.unavailable(`HTTP ${res.status} em ${path.split('?')[0]}`)
  }

  private async fetchOrFail(path: string, { method = 'GET', body, timeoutMs = this.timeoutMs }: RequestOptions): Promise<Response> {
    const url = `${this.config.url.replace(/\/$/, '')}/api/v3${path}`
    const headers: Record<string, string> = { 'X-Api-Key': this.config.apiKey }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    try {
      return await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error: unknown) {
      throw this.unavailable(error instanceof Error ? error.message : String(error))
    }
  }

  private unavailable(reason: string): SonarrGatewayError {
    return new SonarrGatewayError(`Sonarr indisponível em ${this.config.url}: ${reason}`)
  }
}
