// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { testSite } from '../test/animesFhdFixtures.js'
import { FakeAnimesFhd, type VideoAnswer } from '../test/FakeAnimesFhd.js'
import { DubbedSiteError, SiteRefusedError, describeRequest, SiteBlockedError, type SiteStep } from './siteErrors.js'
import { ANIMESFHD } from './dubbedSources.js'
import { assertAccepted } from './siteAnswer.js'
import type { SiteLimits } from './siteLimits.js'

const sites: FakeAnimesFhd[] = []
afterEach(async () => void (await Promise.all(sites.splice(0).map((site) => site.close()))))

const STEPS: SiteStep[] = ['catalogo', 'episodios', 'link', 'video']
const HOUR = 3_600_000
const minutesLeft = (limits: SiteLimits) => Math.round((Date.parse(limits.readBlock()?.until ?? '') - Date.now()) / 60_000)

async function ask(answer: VideoAnswer, step: SiteStep = 'link', idleTimeoutMs?: number) {
  const fake = await FakeAnimesFhd.start({ answerAddon: answer })
  sites.push(fake)
  const { site, limits } = await testSite()
  const request = () => site.request(`${fake.addonUrl}/x?_v=secret`, { step, idleTimeoutMs }, (res) => assertAccepted(res, ANIMESFHD, () => true, '')).catch((error: unknown) => error)
  return { fake, limits, request, error: await request() }
}
const answer = (status: number, headers: Record<string, string> = {}, body = ''): VideoAnswer => (_req, res) => void res.writeHead(status, headers).end(body)

describe('SiteClient', () => {
  it('403, 429 and 503 are a refusal in every step, and nothing else is asked', async () => {
    for (const step of STEPS) for (const status of [403, 429, 503]) {
      const { fake, limits, request, error } = await ask(answer(status), step)
      expect(error, `${step} ${status}`).toBeInstanceOf(SiteRefusedError)
      expect(describeRequest(error)).toEqual({ source: 'animesfhd', step, host: '127.0.0.1', status, cloudflare: false })
      expect(limits.readBlock()).toMatchObject({ reason: 'refused', blocksSearch: step !== 'video' })
      expect(await request()).toBeInstanceOf(SiteBlockedError)
      expect(fake.requests).toHaveLength(1)
    }
  })

  it('500, a silence and a broken connection are common errors, without a pause', async () => {
    const failures: [VideoAnswer, number | undefined, number | undefined][] = [[answer(500), undefined, 500], [() => {}, 50, undefined], [(_req, res) => void res.destroy(), undefined, undefined]]
    for (const [failure, idleTimeoutMs, status] of failures) {
      const { limits, error } = await ask(failure, 'episodios', idleTimeoutMs)
      expect(error).toBeInstanceOf(DubbedSiteError)
      expect(error).not.toBeInstanceOf(SiteRefusedError)
      expect(describeRequest(error)).toEqual({ source: 'animesfhd', step: 'episodios', host: '127.0.0.1', ...(status && { status }), cloudflare: false })
      expect(limits.readBlock()).toBeNull()
    }
  })

  it('tells a page of Cloudflare, by the header or by the text', async () => {
    for (const page of [answer(403, { 'cf-mitigated': 'challenge' }), answer(503, {}, '<span>Cloudflare Ray ID: 1</span>'), answer(522, {}, '<div id="cf-error-details">')]) {
      expect(describeRequest((await ask(page)).error)).toMatchObject({ cloudflare: true })
    }
  })

  it('never says the address of the request, only the name of the host', async () => {
    const { error } = await ask(answer(403))
    expect(JSON.stringify([describeRequest(error), (error as Error).message])).not.toMatch(/secret|_v|stremio/)
  })

  it('obeys Retry-After in seconds or as a date, in 429 and 503', async () => {
    expect(minutesLeft((await ask(answer(429, { 'Retry-After': '18000' }))).limits)).toBe(300)
    expect(minutesLeft((await ask(answer(503, { 'Retry-After': new Date(Date.now() + 4 * HOUR).toUTCString() }))).limits)).toBe(240)
    for (const text of ['60', 'amanhã', '-5', '9'.repeat(30)]) expect(minutesLeft((await ask(answer(429, { 'Retry-After': text }))).limits), text).toBe(60)
    expect(minutesLeft((await ask(answer(403, { 'Retry-After': '18000' }))).limits)).toBe(60)
  })

  it('follows the host of the redirect that failed', async () => {
    const other = await FakeAnimesFhd.start({ answerAddon: answer(403) })
    sites.push(other)
    const { error } = await ask((_req, res) => void res.writeHead(307, { Location: `${other.url.replace('127.0.0.1', 'localhost')}/y?_v=t` }).end())
    // localhost may be ::1 first, where the fake does not listen: either way the failure is there.
    expect(describeRequest(error)).toMatchObject({ host: 'localhost' })
  })

  it('counts a video before asking for it, and only the videos', async () => {
    const { limits, request } = await ask(answer(200), 'video')
    for (let count = 1; count < 50; count += 1) await limits.countDownload()
    expect(limits.readBlock()?.reason).toBe('dailyLimit')
    expect(await request()).toBeInstanceOf(SiteBlockedError)
    const addon = await ask(answer(200), 'catalogo')
    for (let count = 0; count < 49; count += 1) await addon.limits.countDownload()
    expect(addon.limits.readBlock()).toBeNull()
  })
})
