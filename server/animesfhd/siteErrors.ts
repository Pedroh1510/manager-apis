import type { LogContext } from '../logger.js'
import type { DubbedSource, DubbedSourceId } from './dubbedSources.js'

/** Which request it was: the search, the episode list, the link of the player or the video itself. */
export type SiteStep = 'catalogo' | 'episodios' | 'link' | 'video'

export interface FailedRequest {
  source: DubbedSourceId
  step: SiteStep
  /** Only the name: the rest of the address has the signed token. Null when no host was asked. */
  host: string | null
  /** Null when no answer came. */
  status: number | null
}

/**
 * Any failure of a dubbed source or of its file, with a pt-BR message safe to show (502). It never quotes the signed link, the access token
 * or text sent by the site.
 */
export class DubbedSiteError extends Error {
  /** Filled in by SiteClient; null when the failure is not of a request to the site. */
  request: FailedRequest | null = null
  /** The answer was a page of Cloudflare, not of the site. */
  readonly isCloudflare: boolean

  constructor(message: string, { isCloudflare = false, ...options }: ErrorOptions & { isCloudflare?: boolean } = {}) {
    super(message, options)
    this.isCloudflare = isCloudflare
  }
}

/** The request worked, but what came is not a video of an episode: it says nothing about the other episodes. */
export class UnfitVideoError extends DubbedSiteError {}

/** Nothing was asked: the site refused a short time ago, or the downloads of the day are over (409). */
export class SiteBlockedError extends DubbedSiteError {
  constructor(readonly source: DubbedSourceId, message: string) {
    super(message)
  }
}

/** Every source that could be asked answered, and none has the episode dubbed: an answer, not a failure. */
export class NoDubbedEpisodeError extends DubbedSiteError {}

/** A link that came from the site points somewhere this server must not go. */
export class UnsafeUrlError extends DubbedSiteError {
  constructor(reason: string) {
    super(`endereço recusado: ${reason}`)
  }
}

/** The site does not want to serve this client. It is a state of the product: nothing works around it. */
export class SiteRefusedError extends DubbedSiteError {
  /** What its `Retry-After` asked for, or null. */
  readonly retryAfterMs: number | null

  constructor({ name }: DubbedSource, details: string, { retryAfterMs = null, isCloudflare }: { retryAfterMs?: number | null; isCloudflare?: boolean } = {}) {
    super(`${name} recusou o download (${details})`, { isCloudflare })
    this.retryAfterMs = retryAfterMs
  }
}

/** (404) */
export class AnimesFhdEntryNotFoundError extends DubbedSiteError {
  constructor(entryId: string) {
    super(`${entryId} não existe no AnimesFHD`)
  }
}

/**
 * Turns whatever a request or its body raised into an error of this module; an abort asked by the caller stays as it is.
 * @example throw toDubbedSiteError(error, 'cdn.example.com', signal)
 */
export function toDubbedSiteError(error: unknown, host: string, signal: AbortSignal): unknown {
  if (error instanceof DubbedSiteError) return error
  if (signal.aborted) {
    const isTimeout = (signal.reason as Error | undefined)?.name === 'TimeoutError'
    return isTimeout ? new DubbedSiteError(`tempo esgotado em ${host}`) : signal.reason
  }
  const code = (error as NodeJS.ErrnoException | null)?.code
  return new DubbedSiteError(`conexão com ${host} falhou (${code ?? 'sem código'})`, { cause: error })
}

/**
 * For the log: the source, the step, the host, the status and whether Cloudflare answered; empty when no request failed.
 * @example logger.error('dubbed download failed', { reason, ...describeRequest(error) })
 */
export function describeRequest(error: unknown): LogContext {
  if (!(error instanceof DubbedSiteError) || !error.request) return {}
  const { source, step, host, status } = error.request
  return { source, step, ...(host !== null && { host }), ...(status !== null && { status }), cloudflare: error.isCloudflare }
}
