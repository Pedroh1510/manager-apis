import { createWriteStream } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { accessHeaders } from './accessToken.js'
import { UnfitVideoError } from './siteErrors.js'
import { assertAccepted } from './siteAnswer.js'
import type { SiteClient } from './siteClient.js'

export interface VideoLimits {
  minBytes: number
  maxBytes: number
}

const MB = 1024 ** 2
/** An episode has ~110 MB: less than the minimum is an error page or a trap, and a film stays below the maximum. */
export const VIDEO_LIMITS: VideoLimits = { minBytes: 20 * MB, maxBytes: 3 * 1024 * MB }

export interface VideoDownloadOptions {
  signal: AbortSignal
  site: SiteClient
  /** ANIMESFHD_ACCESS_TOKEN, or null; always null for another source. */
  accessToken: string | null
  /** 0-100, whole, only when it changes; silent when the server does not declare the size. */
  onProgress?: (percent: number) => void
  /** Only the tests change it. */
  limits?: VideoLimits
  idleTimeoutMs?: number
}

const isVideo = (contentType: string) => /^video\//i.test(contentType)
const inMb = (bytes: number) => `${Math.round(bytes / MB)} MB`
const tooLarge = (maxBytes: number) => new UnfitVideoError(`vídeo maior que o limite de ${inMb(maxBytes)}`)
const tooSmall = (minBytes: number) => new UnfitVideoError(`vídeo menor que o mínimo de ${inMb(minBytes)}`)
const notMp4 = (siteName: string) => new UnfitVideoError(`o arquivo do ${siteName} não é um MP4`)

function declaredSize(res: IncomingMessage): number | null {
  const size = Number(res.headers['content-length'])
  return Number.isInteger(size) && size > 0 ? size : null
}

/** Counts the bytes that pass: fails outside the limits and reports the progress. */
function meter({ minBytes, maxBytes }: VideoLimits, total: number | null, onProgress: (percent: number) => void): Transform {
  let received = 0
  let lastPercent = -1
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length
      if (received > maxBytes) return done(tooLarge(maxBytes))
      const percent = total === null ? lastPercent : Math.floor((received / total) * 100)
      if (percent !== lastPercent) onProgress(percent)
      lastPercent = percent
      done(null, chunk)
    },
    flush: (done) => done(received < minBytes ? tooSmall(minBytes) : null),
  })
}

/** An MP4 starts with the size of its first box (4 bytes) and the name of the box. */
const MP4_MARK = Buffer.from('ftyp')
const MP4_MARK_OFFSET = 4
const MP4_START_BYTES = MP4_MARK_OFFSET + MP4_MARK.length

/** Holds the first bytes until they say it is an MP4, so nothing else is written or downloaded to the end. */
function onlyMp4(siteName: string): Transform {
  let start: Buffer | null = Buffer.alloc(0)
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      if (start === null) return done(null, chunk)
      start = Buffer.concat([start, chunk])
      if (start.length < MP4_START_BYTES) return done()
      if (!start.subarray(MP4_MARK_OFFSET, MP4_START_BYTES).equals(MP4_MARK)) return done(notMp4(siteName))
      const held = start
      start = null
      done(null, held)
    },
    flush: (done) => done(start === null ? null : notMp4(siteName)),
  })
}

/**
 * Downloads one MP4 to `path`, a new file, and stops as soon as it is not what was asked. The caller owns the folder and cleans it, in failures too.
 * @example await downloadVideo(link, '/downloads/animesfhd/x/video.mp4', { signal, site, accessToken: null })
 */
export async function downloadVideo(url: string, path: string, options: VideoDownloadOptions): Promise<void> {
  const { signal: stop, site, accessToken, idleTimeoutMs, limits = VIDEO_LIMITS, onProgress = () => {} } = options
  const { name } = site.source
  await site.request(url, { step: 'video', signal: stop, idleTimeoutMs, headers: accessHeaders(accessToken) }, async (res, signal) => {
    await assertAccepted(res, site.source, isVideo, `o link do ${name} não é um vídeo`)
    const total = declaredSize(res)
    if (total !== null && total > limits.maxBytes) throw tooLarge(limits.maxBytes)
    if (total !== null && total < limits.minBytes) throw tooSmall(limits.minBytes)
    await pipeline(res, onlyMp4(name), meter(limits, total, onProgress), createWriteStream(path, { flags: 'wx' }), { signal })
  })
}
