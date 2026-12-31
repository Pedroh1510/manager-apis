// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { ReleaseSummary } from '../sonarr/releases.js'
import { findOtherRelease, type GrabbedRelease } from './otherRelease.js'

const GRAB = { title: '[ToonsHub] Chuhai Lips - 03 (OV)', guid: 'https://nyaa.si/view/1', infoHash: 'ABC123' } satisfies GrabbedRelease
const ON_DISK = 'Existing file on disk has Custom Format score within Custom Format score increment: 11'

const release = (overrides: Partial<ReleaseSummary>): ReleaseSummary => ({
  guid: 'https://nyaa.si/view/2', indexerId: 1, title: '[SubsPlease] Chuhai Lips - 03 (1080p)', indexer: 'Nyaa', quality: 'WEBDL-1080p', size: 1,
  seeders: 9, leechers: 0, ageHours: 5, approved: true, rejections: [], infoHash: 'def456', ...overrides,
})

describe('findOtherRelease', () => {
  it('finds an approved release that is not the one already downloaded', () => {
    expect(findOtherRelease([release({})], GRAB)).toBe('approved')
  })

  it.each([
    ['guid', { guid: GRAB.guid }],
    ['info hash, whatever the case', { infoHash: 'abc123' }],
    ['title, whatever the case and the language mark', { title: '[toonshub] chuhai lips - 03 (OV) [Legenda EN]' }],
  ])('the same release by its %s does not count', (_name, same) => {
    expect(findOtherRelease([release(same)], GRAB)).toBe('none')
  })

  it('a refused release does not count', () => {
    expect(findOtherRelease([release({ approved: false, rejections: ['Quality not wanted'] })], GRAB)).toBe('none')
    expect(findOtherRelease([], GRAB)).toBe('none')
  })

  it('tells apart a release refused only because of the file on disk', () => {
    expect(findOtherRelease([release({ approved: false, rejections: [ON_DISK] })], GRAB)).toBe('blocked_by_file')
    expect(findOtherRelease([release({ approved: false, rejections: ['Existing file meets cutoff: Bluray-1080p'] })], GRAB)).toBe('blocked_by_file')
    expect(findOtherRelease([release({ approved: false, rejections: [ON_DISK, 'Not enough seeders: 0. Minimum seeders: 1'] })], GRAB)).toBe('none')
    expect(findOtherRelease([release({ approved: false, rejections: [] })], GRAB)).toBe('none')
  })
})
