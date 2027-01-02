// @vitest-environment node
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { ANIMESFHD, FENIXFLIX } from './dubbedSources.js'
import { SiteBlockedError } from './siteErrors.js'
import { describeBlock, MAX_DAILY_DOWNLOADS, SiteLimits } from './siteLimits.js'

const HOUR = 3_600_000
/** 13:55 in Brasília. */
const START = Date.parse('2027-01-02T16:55:00Z')

/** `restart` opens the same record again, as a new container does. */
async function scenario({ random = 0, dataDir = mkdtempSync(join(tmpdir(), 'afhd-limits-')) } = {}) {
  const clock = { now: START }
  const lines: string[] = []
  const open = () => SiteLimits.open(ANIMESFHD, dataDir, { logger: createJsonLogger((line) => lines.push(line)), now: () => clock.now, random: () => random })
  return { clock, lines, dataDir, restart: open, limits: await open() }
}
const hoursPaused = (limits: SiteLimits, clock: { now: number }) => {
  const block = limits.readBlock()
  return block && (Date.parse(block.until) - clock.now) / HOUR
}

describe('SiteLimits pause', () => {
  it('grows at each refusal in a row: 1 h, 3 h, 12 h and no more', async () => {
    const { limits, clock } = await scenario()
    expect(limits.readBlock()).toBeNull()
    for (const hours of [1, 3, 12, 12]) {
      await limits.refused('link', null)
      expect(hoursPaused(limits, clock)).toBe(hours)
      clock.now += hours * HOUR - 1
      expect(limits.readBlock()).not.toBeNull()
      clock.now += 1
      expect(limits.readBlock()).toBeNull()
    }
  })

  it('goes back to 1 h after a download that worked', async () => {
    const { limits, clock } = await scenario()
    await limits.refused('link', null)
    clock.now += HOUR
    await limits.videoServed()
    await limits.refused('link', null)
    expect(hoursPaused(limits, clock)).toBe(1)
  })

  it('the variation only makes it longer, up to 10%', async () => {
    const { limits, clock } = await scenario({ random: 0.999999 })
    await limits.refused('link', null)
    expect(hoursPaused(limits, clock)).toBeGreaterThan(1.09)
    expect(hoursPaused(limits, clock)).toBeLessThanOrEqual(1.1)
  })

  it('Retry-After counts when it is longer than 1 h, never less than 1 h', async () => {
    for (const [asked, hours] of [[5 * HOUR, 5], [60_000, 1]]) {
      const { limits, clock } = await scenario()
      await limits.refused('video', asked)
      expect(hoursPaused(limits, clock)).toBe(hours)
    }
  })

  it('two requests refused together are one refusal, and the longer pause stays', async () => {
    const { limits, clock } = await scenario()
    await Promise.all([limits.refused('link', 5 * HOUR), limits.refused('catalogo', null)])
    expect(hoursPaused(limits, clock)).toBe(5)
    clock.now += 5 * HOUR
    await limits.refused('link', null)
    expect(hoursPaused(limits, clock)).toBe(3)
  })

  it('stops the search only when the addon refused', async () => {
    const { limits } = await scenario()
    await limits.refused('video', null)
    expect(limits.readBlock()).toMatchObject({ reason: 'refused', blocksSearch: false })
    for (const step of ['catalogo', 'episodios'] as const) expect(() => limits.assertOpen(step)).not.toThrow()
    for (const step of ['link', 'video'] as const) expect(() => limits.assertOpen(step)).toThrow(SiteBlockedError)
    await limits.refused('catalogo', null)
    expect(limits.readBlock()?.blocksSearch).toBe(true)
    for (const step of ['catalogo', 'episodios', 'link', 'video'] as const) expect(() => limits.assertOpen(step)).toThrow('AnimesFHD recusou; tente depois de 14:55')
  })

  it('survives a restart, with its level', async () => {
    const { limits, clock, restart } = await scenario()
    await limits.refused('link', null)
    expect((await restart()).readBlock()).toEqual(limits.readBlock())
    clock.now += HOUR
    const restarted = await restart()
    expect(restarted.readBlock()).toBeNull()
    await restarted.refused('link', null)
    expect(hoursPaused(restarted, clock)).toBe(3)
  })

  it('a record it cannot read pauses for 1 h instead of letting everything through', async () => {
    for (const text of ['{', '[]', '{"pausedUntil":"x"}']) {
      const dataDir = mkdtempSync(join(tmpdir(), 'afhd-limits-'))
      writeFileSync(join(dataDir, 'limites-animesfhd.json'), text)
      const { limits, clock, lines } = await scenario({ dataDir })
      expect([hoursPaused(limits, clock), limits.readBlock()?.blocksSearch]).toEqual([1, true])
      expect(lines.join()).toContain('dubbed source limits unreadable')
    }
  })

  it('each source has its own pause, count and file', async () => {
    const { limits, dataDir } = await scenario()
    const fenix = await SiteLimits.open(FENIXFLIX, dataDir, { logger: createJsonLogger(() => {}), now: () => START, random: () => 0 })
    await fenix.refused('link', null)
    await fenix.countDownload()
    expect([limits.readBlock(), limits.readDaily().used, fenix.readDaily().used]).toEqual([null, 0, 1])
    expect(() => fenix.assertOpen('link')).toThrow('FenixFlix recusou; tente depois de 14:55')
    expect(readdirSync(dataDir)).toEqual(['limites-fenixflix.json'])
  })

  it('a record it cannot write is logged and still counts in memory', async () => {
    const { limits, lines } = await scenario({ dataDir: '/proc/nada' })
    await limits.refused('link', null)
    expect(limits.readBlock()).not.toBeNull()
    expect(lines.join()).toContain('dubbed source limits not saved')
  })
})

describe('SiteLimits daily limit', () => {
  it('blocks downloads, not the search, after 50 in the day of Brasília', async () => {
    const { limits, clock, restart } = await scenario()
    expect(MAX_DAILY_DOWNLOADS).toBe(50)
    for (let count = 0; count < 49; count += 1) await limits.countDownload()
    expect(limits.readBlock()).toBeNull()
    await limits.countDownload()
    expect(limits.readBlock()).toEqual({ reason: 'dailyLimit', until: '2027-01-03T03:00:00.000Z', blocksSearch: false })
    expect(() => limits.assertOpen('link')).toThrow('Teto diário do AnimesFHD atingido')
    expect(() => limits.assertOpen('catalogo')).not.toThrow()
    clock.now = Date.parse('2027-01-03T02:59:59Z')
    expect((await restart()).readBlock()?.reason).toBe('dailyLimit')
    clock.now = Date.parse('2027-01-03T03:00:00Z')
    expect([limits.readBlock(), (await restart()).readBlock()]).toEqual([null, null])
    await limits.countDownload()
    expect(limits.readBlock()).toBeNull()
  })
})

describe('describeBlock', () => {
  it('tells how many videos were asked today, and starts again at midnight of Brasília', async () => {
    const { limits, clock } = await scenario()
    expect(limits.readDaily()).toEqual({ used: 0, limit: MAX_DAILY_DOWNLOADS })
    await limits.countDownload()
    await limits.countDownload()
    expect(limits.readDaily()).toEqual({ used: 2, limit: MAX_DAILY_DOWNLOADS })
    clock.now = Date.parse('2027-01-03T03:00:00Z')
    expect(limits.readDaily()).toEqual({ used: 0, limit: MAX_DAILY_DOWNLOADS })
  })

  it('tells the time in Brasília, and the day when it is another one', () => {
    const block = (until: string) => describeBlock(ANIMESFHD, { reason: 'refused', until, blocksSearch: true }, START)
    expect(block('2027-01-02T17:55:00Z')).toBe('AnimesFHD recusou; tente depois de 14:55')
    expect(block('2027-01-03T04:10:00Z')).toBe('AnimesFHD recusou; tente depois de 01:10 de 03/01')
  })
})
