// @vitest-environment node
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FakeAnimesFhd, LOCAL_POLICY, refuseDirectAccess, type FakeAnimesFhdOptions, type VideoAnswer } from '../test/FakeAnimesFhd.js'
import { AnimesFhdError, AnimesFhdRefusedError } from './animesFhdErrors.js'
import { downloadVideo, type VideoDownloadOptions } from './videoDownload.js'

const sites: FakeAnimesFhd[] = []
afterEach(async () => void (await Promise.all(sites.splice(0).map((site) => site.close()))))

const TOKEN = 't0ken-abc'

async function download(site: FakeAnimesFhdOptions, options: Partial<VideoDownloadOptions> = {}) {
  const fake = await FakeAnimesFhd.start(site)
  sites.push(fake)
  const path = join(mkdtempSync(join(tmpdir(), 'afhd-')), 'video.mp4')
  const result = downloadVideo(`${fake.url}/link/1?_v=signed`, path, { signal: AbortSignal.timeout(5000), policy: LOCAL_POLICY, accessToken: null, ...options })
  return { fake, path, result }
}
const answer = (status: number, headers: Record<string, string>, body = ''): VideoAnswer => (_req, res) => void res.writeHead(status, headers).end(body)

describe('downloadVideo', () => {
  it('writes the file and tells the progress', async () => {
    const progress: number[] = []
    const { path, result } = await download({ video: Buffer.alloc(300_000, 1) }, { onProgress: (percent) => progress.push(percent) })
    await result
    expect(readFileSync(path)).toHaveLength(300_000)
    expect(progress.at(-1)).toBe(100)
    expect(progress).toEqual([...new Set(progress)].sort((a, b) => a - b))
  })

  it('reads every kind of refusal as one', async () => {
    const refusals: [VideoAnswer, string][] = [
      [refuseDirectAccess, 'HTTP 403, DIRECT_ACCESS'],
      [answer(403, { 'cf-mitigated': 'challenge' }, 'Just a moment...'), 'HTTP 403, Cloudflare'],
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
    ]
    for (const [answerVideo, message] of failures) {
      const error = await (await download({ answerVideo })).result.catch((failure: unknown) => failure as Error)
      expect(error).toBeInstanceOf(AnimesFhdError)
      expect(error).not.toBeInstanceOf(AnimesFhdRefusedError)
      expect((error as Error).message).toContain(message)
    }
  })

  it('limits the size, declared or not', async () => {
    const declared = await download({ video: Buffer.alloc(2000) }, { maxBytes: 1000 })
    await expect(declared.result).rejects.toThrow('maior que o limite')
    const streamed = await download({ answerVideo: (_req, res) => void res.writeHead(200, { 'Content-Type': 'video/mp4' }).end(Buffer.alloc(2000)) }, { maxBytes: 1000 })
    await expect(streamed.result).rejects.toThrow('maior que o limite')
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
