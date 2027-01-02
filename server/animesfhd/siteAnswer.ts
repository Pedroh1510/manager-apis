import type { IncomingMessage } from 'node:http'
import type { DubbedSource } from './dubbedSources.js'
import { DubbedSiteError, SiteRefusedError, UnfitVideoError } from './siteErrors.js'

const HTTP_OK = 200
/** Not allowed, or asked to slow down: both mean "stop asking". */
const REFUSAL_STATUSES = [401, 403, 429, 451, 503]
/** The ones that may say for how long. */
const RETRY_AFTER_STATUSES = [429, 503]
/** Last moment a Date can hold. */
const MAX_TIME_MS = 8.64e15
/** The text of the CDN for a client that is not its player. */
const DIRECT_ACCESS = 'DIRECT_ACCESS'
/** Cloudflare puts it in every answer where it stopped the request. */
const CLOUDFLARE_HEADER = 'cf-mitigated'
/** In its own pages, the ones without the header included. */
const CLOUDFLARE_PAGE = /cf-error-details|cloudflare ray id|attention required! \| cloudflare/i
const MAX_PAGE_BYTES = 64 * 1024

/** The start of an error page; a page that breaks midway still tells what it told. */
async function readPage(res: IncomingMessage): Promise<string> {
  let page = ''
  try {
    for await (const chunk of res) {
      page += String(chunk)
      if (page.length >= MAX_PAGE_BYTES) break
    }
  } catch {
    return page
  }
  return page
}

/** `Retry-After` in ms, from seconds or a date; null when absent or not usable. */
function readRetryAfter(res: IncomingMessage): number | null {
  const text = res.headers['retry-after']?.trim() ?? ''
  const ms = /^\d+$/.test(text) ? Number(text) * 1000 : Date.parse(text) - Date.now()
  return ms > 0 && Date.now() + ms < MAX_TIME_MS ? ms : null
}

/**
 * Lets only a 200 through. A refusal becomes SiteRefusedError, whatever its shape; `isExpected` says whether the
 * type of a 200 is the right one, since the refusal page may come as 200 too.
 * @example await assertAccepted(res, ANIMESFHD, (type) => type.startsWith('video/'), 'o link não é um vídeo')
 */
export async function assertAccepted(res: IncomingMessage, source: DubbedSource, isExpected: (contentType: string) => boolean, unexpected: string): Promise<void> {
  const status = res.statusCode ?? 0
  if (status === HTTP_OK && isExpected(res.headers['content-type'] ?? '')) return
  const isMitigated = res.headers[CLOUDFLARE_HEADER] !== undefined
  const page = await readPage(res)
  const isDirectAccess = page.includes(DIRECT_ACCESS)
  const isCloudflare = isMitigated || CLOUDFLARE_PAGE.test(page)
  res.destroy()
  if (REFUSAL_STATUSES.includes(status) || isMitigated || isDirectAccess) {
    throw new SiteRefusedError(source, [`HTTP ${status}`, isDirectAccess && DIRECT_ACCESS, isCloudflare && 'Cloudflare'].filter(Boolean).join(', '), {
      retryAfterMs: RETRY_AFTER_STATUSES.includes(status) ? readRetryAfter(res) : null,
      isCloudflare,
    })
  }
  if (status === HTTP_OK) throw new UnfitVideoError(unexpected)
  throw new DubbedSiteError(`${source.name} respondeu HTTP ${status}`, { isCloudflare })
}
