import type { IncomingMessage } from 'node:http'
import type { DubbedSource } from './dubbedSources.js'
import { openUrl, type DestinationPolicy } from './honestHttp.js'
import { RequestPace } from './requestPace.js'
import { DubbedSiteError, SiteRefusedError, toDubbedSiteError, type SiteStep } from './siteErrors.js'
import type { SiteLimits } from './siteLimits.js'

const ADDON_REQUESTS = 6
const ADDON_WINDOW_MS = 60 * 1000

export interface SiteRequest {
  step: SiteStep
  /** Stops the request, its wait for a turn included. */
  signal?: AbortSignal
  /** Longest time for the whole answer, counted after the wait for a turn. */
  timeoutMs?: number
  /** Sent to the first host only. */
  headers?: Record<string, string>
  idleTimeoutMs?: number
}

/** Errors of the file, not of the network: they carry the system call. */
const isDiskError = (error: unknown) => ['open', 'write', 'close'].includes((error as NodeJS.ErrnoException | null)?.syscall ?? '')

/**
 * The only way to a dubbed source in this server; one per source. It keeps the addon at 6 requests per minute, asks nothing
 * during a pause, turns a refusal into a pause and writes in each error which request failed. It never tries again.
 * @example await new SiteClient(PUBLIC_HTTPS, limits).request(url, { step: 'catalogo' }, async (res) => text(res))
 */
export class SiteClient {
  private readonly addonPace = new RequestPace(ADDON_REQUESTS, ADDON_WINDOW_MS)

  constructor(private readonly policy: DestinationPolicy, private readonly limits: SiteLimits) {}

  get source(): DubbedSource {
    return this.limits.source
  }

  /** Throws SiteBlockedError when a request of this step must not go out now. */
  assertOpen(step: SiteStep): void {
    this.limits.assertOpen(step)
  }

  /** `read` checks and consumes the answer; whatever it throws is a failure of this request. */
  async request<T>(url: string, options: SiteRequest, read: (res: IncomingMessage, signal: AbortSignal) => Promise<T>): Promise<T> {
    const { step, signal: stop, timeoutMs, headers, idleTimeoutMs } = options
    await this.waitForTurn(step, stop)
    const signals = [stop, timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs)].filter((signal) => signal !== undefined)
    const signal = AbortSignal.any(signals)
    let host: string | null = null
    let res: IncomingMessage | null = null
    try {
      res = await openUrl(url, { signal, policy: this.policy, headers, idleTimeoutMs, onHost: (name) => (host = name) })
      const result = await read(res, signal)
      if (step === 'video') await this.limits.videoServed()
      return result
    } catch (error: unknown) {
      if (isDiskError(error)) throw error
      const failure = toDubbedSiteError(error, this.source.name, signal)
      if (failure instanceof DubbedSiteError) failure.request = { source: this.source.id, step, host, status: res?.statusCode ?? null }
      if (failure instanceof SiteRefusedError) await this.limits.refused(step, failure.retryAfterMs)
      throw failure
    } finally {
      res?.destroy()
    }
  }

  private async waitForTurn(step: SiteStep, signal?: AbortSignal): Promise<void> {
    this.limits.assertOpen(step)
    if (step === 'video') return this.limits.countDownload()
    await this.addonPace.wait(signal)
    // A refusal may have come while this one waited.
    this.limits.assertOpen(step)
  }
}
