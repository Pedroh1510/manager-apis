import { createWriteStream } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { accessHeaders } from './accessToken.js'
import { AnimesFhdError, toAnimesFhdError } from './animesFhdErrors.js'
import { openUrl, type DestinationPolicy } from './honestHttp.js'
import { assertAccepted } from './siteAnswer.js'

/** An episode has ~110 MB; a film in the same quality stays far below. */
export const MAX_VIDEO_BYTES = 2 * 1024 ** 3

export interface VideoDownloadOptions {
  signal: AbortSignal
  policy: DestinationPolicy
  /** ANIMESFHD_ACCESS_TOKEN, or null. */
  accessToken: string | null
  /** 0-100, whole, only when it changes; silent when the server does not declare the size. */
  onProgress?: (percent: number) => void
  maxBytes?: number
  idleTimeoutMs?: number
}

const isVideo = (contentType: string) => /^(video\/|application\/octet-stream)/i.test(contentType)
const tooLarge = (maxBytes: number) => new AnimesFhdError(`vídeo maior que o limite de ${maxBytes} bytes`)

function declaredSize(res: IncomingMessage): number | null {
  const size = Number(res.headers['content-length'])
  return Number.isInteger(size) && size > 0 ? size : null
}

/** Counts the bytes that pass: fails over the limit and reports the progress. */
function meter(maxBytes: number, total: number | null, onProgress: (percent: number) => void): Transform {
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
  })
}

/**
 * Downloads one video to `path`, a new file. The caller owns the folder and cleans it, in failures too.
 * @example await downloadVideo(link, '/downloads/animesfhd/x/video.mp4', { signal, policy: PUBLIC_HTTPS, accessToken: null })
 */
export async function downloadVideo(url: string, path: string, options: VideoDownloadOptions): Promise<void> {
  const { signal, policy, accessToken, idleTimeoutMs, maxBytes = MAX_VIDEO_BYTES, onProgress = () => {} } = options
  const res = await openUrl(url, { signal, policy, idleTimeoutMs, headers: accessHeaders(accessToken) })
  try {
    await assertAccepted(res, isVideo, 'o link do AnimesFHD não é um vídeo')
    const total = declaredSize(res)
    if (total !== null && total > maxBytes) throw tooLarge(maxBytes)
    await pipeline(res, meter(maxBytes, total, onProgress), createWriteStream(path, { flags: 'wx' }), { signal })
  } catch (error: unknown) {
    res.destroy()
    throw isDiskError(error) ? error : toAnimesFhdError(error, 'AnimesFHD', signal)
  }
}

/** Errors of the file, not of the network: they carry the system call. */
const isDiskError = (error: unknown) => ['open', 'write', 'close'].includes((error as NodeJS.ErrnoException | null)?.syscall ?? '')
