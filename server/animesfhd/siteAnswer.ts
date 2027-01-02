import type { IncomingMessage } from 'node:http'
import { AnimesFhdError, AnimesFhdRefusedError } from './animesFhdErrors.js'

const HTTP_OK = 200
/** Not allowed, or asked to slow down: both mean "stop asking". */
const REFUSAL_STATUSES = [401, 403, 429, 451]
/** The text of the CDN for a client that is not its player. */
const DIRECT_ACCESS = 'DIRECT_ACCESS'
/** Cloudflare puts it in every answer where it stopped the request. */
const CLOUDFLARE_HEADER = 'cf-mitigated'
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

/**
 * Lets only a 200 through. A refusal becomes AnimesFhdRefusedError, whatever its shape; `isExpected` says whether the
 * type of a 200 is the right one, since the refusal page may come as 200 too.
 * @example await assertAccepted(res, (type) => type.startsWith('video/'), 'o link não é um vídeo')
 */
export async function assertAccepted(res: IncomingMessage, isExpected: (contentType: string) => boolean, unexpected: string): Promise<void> {
  const status = res.statusCode ?? 0
  if (status === HTTP_OK && isExpected(res.headers['content-type'] ?? '')) return
  const isCloudflare = res.headers[CLOUDFLARE_HEADER] !== undefined
  const isDirectAccess = (await readPage(res)).includes(DIRECT_ACCESS)
  res.destroy()
  if (REFUSAL_STATUSES.includes(status) || isCloudflare || isDirectAccess) {
    throw new AnimesFhdRefusedError([`HTTP ${status}`, isDirectAccess && DIRECT_ACCESS, isCloudflare && 'Cloudflare'].filter(Boolean).join(', '))
  }
  throw new AnimesFhdError(status === HTTP_OK ? unexpected : `AnimesFHD respondeu HTTP ${status}`)
}
