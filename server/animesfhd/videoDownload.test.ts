// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { testSite } from '../test/animesFhdFixtures.js'
import { fakeMp4, FakeAnimesFhd, refuseDirectAccess, type FakeAnimesFhdOptions, type VideoAnswer } from '../test/FakeAnimesFhd.js'
import { AnimesFhdError, AnimesFhdRefusedError } from './animesFhdErrors.js'
import { downloadVideo, VIDEO_LIMITS, type VideoDownloadOptions } from './videoDownload.js'

const sites: FakeAnimesFhd[] = []
afterEach(async () => void (await Promise.all(sites.splice(0).map((site) => site.close()))))

const TOKEN = 't0ken-abc'

async function download(site: FakeAnimesFhdOptions, options: Partial<VideoDownloadOptions> = {}) {
  const fake = await FakeAnimesFhd.start(site)
  sites.push(fake)
  const path = join(mkdtempSync(join(tmpdir(), 'afhd-')), 'video.mp4')
  const result = downloadVideo(`${fake.url}/link/1?_v=signed`, path, { signal: AbortSignal.timeout(5000), site: (await testSite()).site, accessToken: null, limits: { minBytes: 1, maxBytes: 1_000_000 }, ...options })
  return { fake, path, result }
}
const answer = (status: number, headers: Record<string, string>, body = ''): VideoAnswer => (_req, res) => void res.writeHead(status, headers).end(body)

describe('downloadVideo', () => {
  it('writes the file and tells the progress', async () => {
    const progress: number[] = []
    const { path, result } = await download({ video: fakeMp4(300_000) }, { onProgress: (percent) => progress.push(percent) })
    await result
    expect(readFileSync(path)).toHaveLength(300_000)
    expect(progress.at(-1)).toBe(100)
    expect(progress).toEqual([...new Set(progress)].sort((a, b) => a - b))
  })

  it('reads every kind of refusal as one', async () => {
    const refusals: [VideoAnswer, string][] = [
      [refuseDirectAccess, 'HTTP 403, DIRECT_ACCESS'],
      [answer(403, { 'cf-mitigated': 'challenge' }, 'Just a moment...'), 'HTTP 403, Cloudflare'],
      [answer(503, {}), 'HTTP 503'],
      [answer(503, { 'cf-mitigated': 'challenge' }), 'HTTP 503, Cloudflare'],
      [answer(401, {}), 'HTTP 401'],
      [answer(429, {}), 'HTTP 429'],
      [answer(200, { 'Content-Type': 'text/html' }, 'Acesso negado. (DIRECT_ACCESS)'), 'HTTP 200, DIRECT_ACCESS'],
    ]
    for (const [answerVideo, reason] of refusals) {
      const { fake, result } = await download({ answerVideo })
      const error = await result.catch((failure: unknown) => failure)
      expect(error, reason).toBeInstanceOf(AnimesFhdRefusedError)
      expect((error as Error).message).toBe(`AnimesFHD recusou o download (${reason})`)
      expect(fake.videoRequests).toBe(1)
    }
  })

  it('other failures are not a refusal', async () => {
    const failures: [VideoAnswer, string][] = [
      [answer(500, {}), 'HTTP 500'],
      [answer(404, {}), 'HTTP 404'],
      [answer(200, { 'Content-Type': 'text/html' }, '<html>'), 'não é um vídeo'],
      [answer(200, { 'Content-Type': 'application/octet-stream' }, fakeMp4(64).toString('latin1')), 'não é um vídeo'],
      [answer(200, {}, fakeMp4(64).toString('latin1')), 'não é um vídeo'],
    ]
    for (const [answerVideo, message] of failures) {
      const error = await (await download({ answerVideo })).result.catch((failure: unknown) => failure as Error)
      expect(error).toBeInstanceOf(AnimesFhdError)
      expect(error).not.toBeInstanceOf(AnimesFhdRefusedError)
      expect((error as Error).message).toContain(message)
    }
  })

  it('takes only 20 MB to 3 GB unless a test says otherwise', async () => {
    expect(VIDEO_LIMITS).toEqual({ minBytes: 20 * 1024 * 1024, maxBytes: 3 * 1024 * 1024 * 1024 })
    await expect((await download({ video: fakeMp4(5000) }, { limits: undefined })).result).rejects.toThrow('vídeo menor que o mínimo de 20 MB')
    const declareHuge: VideoAnswer = (_req, res) => void res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': VIDEO_LIMITS.maxBytes + 1 }).write(fakeMp4(64))
    await expect((await download({ answerVideo: declareHuge }, { limits: undefined })).result).rejects.toThrow('vídeo maior que o limite de 3072 MB')
  })

  it('limits the size, declared or not', async () => {
    const limits = { minBytes: 1000, maxBytes: 3000 }
    const undeclared = (size: number): VideoAnswer => (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'video/mp4' }).write(fakeMp4(size))
      res.end()
    }
    const refused: [FakeAnimesFhdOptions, string][] = [
      [{ video: fakeMp4(999) }, 'menor que o mínimo'], [{ answerVideo: undeclared(999) }, 'menor que o mínimo'],
      [{ video: fakeMp4(3001) }, 'maior que o limite'], [{ answerVideo: undeclared(3001) }, 'maior que o limite'],
    ]
    for (const [site, message] of refused) await expect((await download(site, { limits })).result).rejects.toThrow(message)
    for (const size of [1000, 3000]) await (await download({ answerVideo: undeclared(size) }, { limits })).result
  })

  it('cuts an endless download at the limit', async () => {
    let sent = 0
    const endless: VideoAnswer = (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'video/mp4' }).write(fakeMp4(1000))
      const timer = setInterval(() => void (res.write(Buffer.alloc(1000)), sent += 1000), 1)
      res.on('close', () => clearInterval(timer))
    }
    await expect((await download({ answerVideo: endless }, { limits: { minBytes: 1, maxBytes: 10_000 } })).result).rejects.toThrow('maior que o limite')
    expect(sent).toBeLessThan(1_000_000)
  })

  it('drops what does not start like an MP4, without waiting for the rest or writing it', async () => {
    const starts = (...chunks: Buffer[]): VideoAnswer => async (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'video/mp4' })
      // Never ends: only a check at the start answers before the idle timeout.
      for (const chunk of chunks) await new Promise((resolve) => res.write(chunk, () => setTimeout(resolve, 10)))
    }
    for (const chunks of [[Buffer.from('MZ\x90\0 an executable')], [Buffer.from('#!/b'), Buffer.from('in/sh\n')], [Buffer.from('ftypisom at the wrong place')]]) {
      const { path, result } = await download({ answerVideo: starts(...chunks) })
      await expect(result).rejects.toThrow('o arquivo do AnimesFHD não é um MP4')
      expect(existsSync(path) ? readFileSync(path).length : 0).toBe(0)
    }
    await expect((await download({ video: Buffer.from('ftyp') })).result).rejects.toThrow('não é um MP4')
  })

  it('finds the start of the MP4 in pieces too', async () => {
    const file = fakeMp4(64)
    const { path, result } = await download({ answerVideo: (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'video/mp4' }).write(file.subarray(0, 5))
      setTimeout(() => res.end(file.subarray(5)), 20)
    } })
    await result
    expect(readFileSync(path)).toEqual(file)
  })

  it('a cut download is an error, not a short file', async () => {
    const { result } = await download({
      answerVideo: (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': 2000 })
        res.write(Buffer.alloc(500), () => res.destroy())
      },
    })
    await expect(result).rejects.toBeInstanceOf(AnimesFhdError)
  })

  it('a stalled download ends by itself', async () => {
    const { result } = await download({ answerVideo: (_req, res) => void res.writeHead(200, { 'Content-Type': 'video/mp4' }).write('x') }, { idleTimeoutMs: 50 })
    await expect(result).rejects.toThrow('sem resposta')
  })

  it('sends the access token only when there is one, and never repeats it in an error', async () => {
    const without = await download({})
    await without.result
    expect(without.fake.requests.every(({ headers }) => headers.authorization === undefined)).toBe(true)
    const withToken = await download({ answerVideo: answer(403, {}, TOKEN) }, { accessToken: TOKEN })
    const error = await withToken.result.catch((failure: unknown) => failure as Error)
    expect(withToken.fake.requests[0].headers.authorization).toBe(`Bearer ${TOKEN}`)
    expect(`${(error as Error).message} ${(error as Error).stack}`).not.toContain(TOKEN)
  })
})
