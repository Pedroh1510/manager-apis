// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { ReleaseSummary } from '../sonarr/releases.js'
import { hasOtherRelease, type GrabbedRelease } from './otherRelease.js'

const GRAB = { title: '[ToonsHub] Chuhai Lips - 03 (OV)', guid: 'https://nyaa.si/view/1', infoHash: 'ABC123' } satisfies GrabbedRelease

const release = (overrides: Partial<ReleaseSummary>): ReleaseSummary => ({
  guid: 'https://nyaa.si/view/2', indexerId: 1, title: '[SubsPlease] Chuhai Lips - 03 (1080p)', indexer: 'Nyaa', quality: 'WEBDL-1080p', size: 1,
  seeders: 9, leechers: 0, ageHours: 5, approved: true, rejections: [], infoHash: 'def456', ...overrides,
})

/** Every refusal about the file on disk in Sonarr v4.0.20.3014 (UpgradeDiskSpecification and UpgradeAllowedSpecification). */
const FILE_REFUSALS = [
  'Existing file meets cutoff: Bluray-1080p',
  'Existing file on disk is of equal or higher preference: WEBDL-1080p v1',
  'Existing file on disk is of equal or higher revision: v1',
  'Existing file on disk meets quality cutoff: WEBDL-1080p',
  'Existing file on disk meets Custom Format cutoff: 100',
  'Existing file on disk has a equal or higher Custom Format score: 0',
  'Existing file on disk has Custom Format score within Custom Format score increment: 11',
  "Existing file on disk and Quality Profile 'HD · EN + tradução' does not allow upgrades",
  'Existing file and the Quality profile does not allow upgrades',
]
const refused = (...rejections: string[]) => release({ approved: false, rejections })

describe('hasOtherRelease', () => {
  it('finds an approved release that is not the one already downloaded', () => {
    expect(hasOtherRelease([release({})], GRAB)).toBe(true)
  })

  it.each([
    ['guid', { guid: GRAB.guid }],
    ['info hash, whatever the case', { infoHash: 'abc123' }],
    ['title, whatever the case and the language mark', { title: '[toonshub] chuhai lips - 03 (OV) [Legenda EN]' }],
  ])('the same release by its %s does not count, approved or refused by the file', (_name, same) => {
    expect(hasOtherRelease([release(same), { ...refused(FILE_REFUSALS[0]), ...same }], GRAB)).toBe(false)
  })

  it.each(FILE_REFUSALS)('a release refused only by the file on disk counts: %s', (refusal) => {
    expect(hasOtherRelease([refused(refusal)], GRAB)).toBe(true)
  })

  it('several refusals count only when all are about the file', () => {
    expect(hasOtherRelease([refused(FILE_REFUSALS[1], FILE_REFUSALS[8])], GRAB)).toBe(true)
    expect(hasOtherRelease([refused(FILE_REFUSALS[1], 'Not enough seeders: 0. Minimum seeders: 1')], GRAB)).toBe(false)
  })

  it.each([
    'Quality not wanted in profile: SDTV',
    'Release is blocklisted',
    'Release in queue is of equal or higher preference: WEBDL-1080p',
    'Episode file on disk contains more episodes than this release contains',
    'Existing release group is unknown',
  ])('any other refusal keeps the release out: %s', (refusal) => {
    expect(hasOtherRelease([refused(refusal)], GRAB)).toBe(false)
  })

  it('a refusal without a reason, or no release at all, does not count', () => {
    expect(hasOtherRelease([refused()], GRAB)).toBe(false)
    expect(hasOtherRelease([], GRAB)).toBe(false)
  })
})
