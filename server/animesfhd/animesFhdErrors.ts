import type { LogContext } from '../logger.js'

/** Which request it was: the search, the episode list, the link of the player or the video itself. */
export type SiteStep = 'catalogo' | 'episodios' | 'link' | 'video'

export interface FailedRequest {
  step: SiteStep
  /** Only the name: the rest of the address has the signed token. Null when no host was asked. */
  host: string | null
  /** Null when no answer came. */
  status: number | null
}

/**
 * Any AnimesFHD failure, with a pt-BR message safe to show (502). It never quotes the signed link, the access token
 * or text sent by the site.
 */
export class AnimesFhdError extends Error {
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
export class UnfitVideoError extends AnimesFhdError {}

/** Nothing was asked: the site refused a short time ago, or the downloads of the day are over (409). */
export class SiteBlockedError extends AnimesFhdError {}

/** A link that came from the site points somewhere this server must not go. */
export class UnsafeUrlError extends AnimesFhdError {
  constructor(reason: string) {
    super(`endereço recusado: ${reason}`)
  }
}

/** The site does not want to serve this client. It is a state of the product: nothing works around it. */
export class AnimesFhdRefusedError extends AnimesFhdError {
  /** What its `Retry-After` asked for, or null. */
  readonly retryAfterMs: number | null

  constructor(details: string, { retryAfterMs = null, isCloudflare }: { retryAfterMs?: number | null; isCloudflare?: boolean } = {}) {
    super(`AnimesFHD recusou o download (${details})`, { isCloudflare })
    this.retryAfterMs = retryAfterMs
  }
}

/** (404) */
export class AnimesFhdEntryNotFoundError extends AnimesFhdError {
  constructor(entryId: string) {
    super(`${entryId} não existe no AnimesFHD`)
  }
}

/**
 * Turns whatever a request or its body raised into an error of this module; an abort asked by the caller stays as it is.
 * @example throw toAnimesFhdError(error, 'cdn.example.com', signal)
 */
export function toAnimesFhdError(error: unknown, host: string, signal: AbortSignal): unknown {
  if (error instanceof AnimesFhdError) return error
  if (signal.aborted) {
    const isTimeout = (signal.reason as Error | undefined)?.name === 'TimeoutError'
    return isTimeout ? new AnimesFhdError(`tempo esgotado em ${host}`) : signal.reason
  }
  const code = (error as NodeJS.ErrnoException | null)?.code
  return new AnimesFhdError(`conexão com ${host} falhou (${code ?? 'sem código'})`, { cause: error })
}

/**
 * For the log: the step, the host, the status and whether Cloudflare answered; empty when no request failed.
 * @example logger.error('animesfhd download failed', { reason, ...describeRequest(error) })
 */
export function describeRequest(error: unknown): LogContext {
  if (!(error instanceof AnimesFhdError) || !error.request) return {}
  const { step, host, status } = error.request
  return { step, ...(host !== null && { host }), ...(status !== null && { status }), cloudflare: error.isCloudflare }
}
