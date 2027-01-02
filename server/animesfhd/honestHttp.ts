import { lookup } from 'node:dns'
import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP, type LookupFunction } from 'node:net'
import { DubbedSiteError, toDubbedSiteError, UnsafeUrlError } from './siteErrors.js'
import { isPublicAddress } from './publicAddress.js'

/**
 * Who this client says it is, always the truth. Fixed on purpose: no env, no browser headers, no Referer, no cookies.
 * The same for every site: a refusal is shown to the user. The version is the one in package.json.
 */
export const USER_AGENT = 'manager-apis/0.0.0'

export const MAX_REDIRECTS = 5
/** Longest silence of a server, before or during the answer. */
export const IDLE_TIMEOUT_MS = 30 * 1000

/** Where a request may go. The links come from the site, so they are data, not trusted. */
export interface DestinationPolicy {
  /** As in `URL.protocol`, e.g. `https:` */
  protocols: readonly string[]
  isAddressAllowed: (address: string) => boolean
}

/** The only policy outside the tests. */
export const PUBLIC_HTTPS: DestinationPolicy = { protocols: ['https:'], isAddressAllowed: isPublicAddress }

export interface OpenOptions {
  signal: AbortSignal
  policy: DestinationPolicy
  /** Sent to the origin of the first address only, like an `Authorization` in fetch. */
  headers?: Record<string, string>
  idleTimeoutMs?: number
  /** Told the name of each host right before it is asked, redirects included. */
  onHost?: (hostname: string) => void
}

const isRedirect = (status: number) => [301, 302, 303, 307, 308].includes(status)

function parseDestination(raw: string, base: URL | undefined, policy: DestinationPolicy): URL {
  if (!URL.canParse(raw, base)) throw new UnsafeUrlError('não é uma URL')
  const url = new URL(raw, base)
  if (!policy.protocols.includes(url.protocol)) throw new UnsafeUrlError(`esquema ${url.protocol}`)
  if (url.username || url.password) throw new UnsafeUrlError('URL com credenciais')
  // Node does not look up an address already written as IP, so this is its only check.
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && !policy.isAddressAllowed(host)) throw new UnsafeUrlError(`${host} não é da internet`)
  return url
}

/** Checks the very addresses the socket will use, so a name cannot change between the check and the connection. */
function guardedLookup(policy: DestinationPolicy): LookupFunction {
  return (hostname, options, callback) => lookup(hostname, options, (error, address, family) => {
    if (error) return callback(error, address, family)
    const addresses = Array.isArray(address) ? address.map((item) => item.address) : [address]
    if (addresses.every(policy.isAddressAllowed)) return callback(null, address, family)
    callback(new UnsafeUrlError(`${hostname} não é da internet`), address, family)
  })
}

function requestOnce(url: URL, headers: Record<string, string>, { signal, policy, idleTimeoutMs = IDLE_TIMEOUT_MS }: OpenOptions): Promise<IncomingMessage> {
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest
  return new Promise((resolve, reject) => {
    let answer: IncomingMessage | null = null
    // `agent: false`: a pooled socket could have been opened by someone else, without the check above.
    const req = send(url, { headers: { ...headers, 'User-Agent': USER_AGENT }, lookup: guardedLookup(policy), agent: false, signal })
    req.setTimeout(idleTimeoutMs, () => {
      const silence = new DubbedSiteError(`sem resposta de ${url.hostname}`)
      if (answer) answer.destroy(silence)
      else req.destroy(silence)
    })
    req.once('response', (res) => {
      answer = res
      resolve(res)
    })
    req.on('error', (error) => reject(toDubbedSiteError(error, url.hostname, signal)))
    req.end()
  })
}

/**
 * GET that follows redirects by hand, checking every destination. Whoever calls it reads or destroys the answer.
 * @example const res = await openUrl('https://animesfhd.org/stremio/manifest.json', { signal, policy: PUBLIC_HTTPS })
 */
export async function openUrl(rawUrl: string, options: OpenOptions): Promise<IncomingMessage> {
  const first = parseDestination(rawUrl, undefined, options.policy)
  let url = first
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    options.onHost?.(url.hostname)
    // nosemgrep: own-await-in-loop — each address comes from the answer before it
    const res = await requestOnce(url, url.origin === first.origin ? options.headers ?? {} : {}, options)
    if (!isRedirect(res.statusCode ?? 0) || !res.headers.location) return res
    res.destroy()
    url = parseDestination(res.headers.location, url, options.policy)
  }
  throw new DubbedSiteError(`redirecionamentos demais em ${first.hostname}`)
}
