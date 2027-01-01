// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { RawMissingEpisode } from './missingEpisodes.js'
import { isWithoutRelease } from './noRelease.js'

const NOW = new Date('2027-01-01T12:00:00Z')
const searched: RawMissingEpisode = {
  id: 60, seriesId: 1, seasonNumber: 1, episodeNumber: 1, title: 'Ep 1', monitored: true, hasFile: false,
  airDateUtc: '2026-12-01T12:00:00Z', lastSearchTime: '2026-12-29T12:00:00Z',
}
const isMarked = (change: Partial<RawMissingEpisode> = {}, queuedIds: number[] = []) => isWithoutRelease({ ...searched, ...change }, new Set(queuedIds), NOW)

describe('isWithoutRelease', () => {
  it('marks a missing, monitored, aired and searched episode out of the queue', () => {
    expect(isMarked()).toBe(true)
    expect(isMarked({}, [61])).toBe(true)
  })

  it.each<[string, Partial<RawMissingEpisode>]>([
    ['has a file', { hasFile: true }],
    ['is not monitored', { monitored: false }],
    ['has not aired', { airDateUtc: '2027-01-01T12:00:01Z' }],
    ['has no air date', { airDateUtc: undefined }],
    ['was never searched', { lastSearchTime: undefined }],
  ])('does not mark an episode that %s', (_reason, change) => {
    expect(isMarked(change)).toBe(false)
  })

  it('does not mark an episode in the download queue', () => {
    expect(isMarked({}, [60])).toBe(false)
  })
})
