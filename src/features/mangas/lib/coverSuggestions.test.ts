import { describe, expect, it } from 'vitest'
import { coverReferenceOf, groupByManga, latestDismissedFirst, matchScore, originLabel, scorePercent, titlePairOf } from './coverSuggestions'
import type { CoverSuggestion } from '../services/types'

const item = (idSuggestion: number, idManga: number) => ({ idSuggestion, idManga }) as CoverSuggestion

describe('coverSuggestions helpers', () => {
  it('rounds the score to an integer percentage', () => {
    expect(scorePercent(0.913)).toBe('91%')
    expect(scorePercent(0.995)).toBe('100%')
  })

  it('groups by manga keeping the first-seen order', () => {
    const groups = groupByManga([item(1, 7), item(2, 3), item(3, 7)])
    expect(groups.map(([idManga, group]) => [idManga, group.map((s) => s.idSuggestion)])).toEqual([
      [7, [1, 3]],
      [3, [2]],
    ])
  })

  it('merges suggestions and conflicts with the latest dismissed first and undated ones last', () => {
    const dismissed = (idSuggestion: number, decidedAt: string | null) => ({ ...item(idSuggestion, 7), decidedAt })
    const conflict = { ...dismissed(3, '2026-12-20T10:00:00.000Z'), conflictIdManga: 12, conflictTitle: 'Bleach' }
    const response = {
      suggestions: [dismissed(1, null), dismissed(2, '2026-12-01T10:00:00.000Z'), dismissed(4, '2027-01-01T10:00:00.000Z')],
      conflicts: [conflict],
    }

    expect(latestDismissedFirst(response).map((s) => s.idSuggestion)).toEqual([4, 3, 2, 1])
  })

  it.each([
    ['cover', 'Capa'],
    ['title', 'Título'],
    ['both', 'Capa + título'],
    [undefined, null],
  ] as const)('labels the origin %s as %s', (origin, label) => {
    expect(originLabel({ origin } as CoverSuggestion)).toBe(label)
  })

  it('scores by the cover, or by the title when there is no cover score', () => {
    expect(matchScore({ score: 0.9, titleSimilarity: 0.2 } as CoverSuggestion)).toBe(0.9)
    expect(matchScore({ score: null, titleSimilarity: 0.95 } as CoverSuggestion)).toBe(0.95)
  })

  describe('coverReferenceOf', () => {
    const link = { coverReferenceType: 'link', coverReferenceIdPlugin: 'mangeek', coverReferenceIdMangaPlugin: 'solo' }

    it.each([
      ['a connector link', { origin: 'cover', ...link }, { kind: 'link', idPlugin: 'mangeek', idMangaPlugin: 'solo' }],
      ['the manga cover', { origin: 'both', coverReferenceType: 'manga' }, { kind: 'manga' }],
      ['a title-only suggestion', { origin: 'title', coverReferenceType: null }, { kind: 'manga' }],
      ['a null reference', { origin: 'cover', coverReferenceType: null }, { kind: 'unregistered' }],
      ['absent fields', {}, { kind: 'unregistered' }],
      ['a link without its ids', { origin: 'cover', coverReferenceType: 'link' }, { kind: 'unregistered' }],
    ])('resolves %s', (_, fields, expected) => {
      expect(coverReferenceOf(fields as CoverSuggestion)).toEqual(expected)
    })
  })

  it('returns the title pair only when both titles are present', () => {
    const pair = { referenceTitle: 'Solo Leveling', matchedTitle: 'Level Up' }
    expect(titlePairOf(pair as CoverSuggestion)).toEqual({ reference: 'Solo Leveling', matched: 'Level Up' })
    expect(titlePairOf({ ...pair, matchedTitle: null } as CoverSuggestion)).toBeNull()
    expect(titlePairOf({} as CoverSuggestion)).toBeNull()
  })
})
