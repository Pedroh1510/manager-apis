// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { dukeNumbering } from '../test/animesFhdFixtures.js'
import { FakeSonarrGateway, type FakeSonarrData } from '../test/FakeSonarrGateway.js'
import { NAMES_TTL_MS, RETRY_MS, SeriesNames } from './seriesNames.js'

function scenario(data: FakeSonarrData) {
  const clock = { now: 0 }
  const lines: string[] = []
  const sonarr = new FakeSonarrGateway(data)
  return { clock, lines, sonarr, names: new SeriesNames(sonarr, createJsonLogger((line) => lines.push(line)), () => clock.now) }
}

describe('SeriesNames', () => {
  it('reads a series once until the copy expires', async () => {
    const { clock, sonarr, names } = scenario({ numberings: { 7: dukeNumbering() } })
    const [first] = await Promise.all([names.read(7), names.read(7)])
    expect(first.title).toBe('The Duke of Death and His Maid')
    expect(first.episodes.get(113)).toEqual({ seasonNumber: 2, episodeNumber: 1, title: 'Title 13' })
    clock.now = NAMES_TTL_MS - 1
    await names.read(7)
    expect(sonarr.calls).toHaveLength(1)
    clock.now = NAMES_TTL_MS
    await names.read(7)
    expect(sonarr.calls).toHaveLength(2)
  })

  it('without Sonarr it answers no names, logs it and waits before asking again', async () => {
    const { clock, lines, sonarr, names } = scenario({ failWith: 'Sonarr fora do ar' })
    expect(await names.read(7)).toEqual({ title: null, episodes: new Map() })
    await names.read(7)
    expect(sonarr.calls).toHaveLength(1)
    expect(lines.map((line) => JSON.parse(line))).toEqual([expect.objectContaining({ level: 'error', msg: 'animesfhd series names unavailable', seriesId: 7, reason: 'Sonarr fora do ar' })])
    clock.now = RETRY_MS
    await names.read(7)
    expect(sonarr.calls).toHaveLength(2)
  })
})
