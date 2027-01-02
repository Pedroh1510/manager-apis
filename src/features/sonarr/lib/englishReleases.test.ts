import { describe, expect, it } from 'vitest'
import type { ReleaseSummary } from '../services/types'
import { englishReleasesOf } from './englishReleases'

const release = (title: string, rejections: string[] = []): ReleaseSummary => ({
  guid: title, indexerId: 1, title, indexer: 'Nyaa', quality: 'WEBDL-1080p', size: 1, seeders: 1, leechers: 0, ageHours: 1, approved: rejections.length === 0, rejections,
})
const SCORE = 'Custom Formats Arquivo EN, Legenda EN have score -10000 below Series profile minimum 0'

describe('englishReleasesOf', () => {
  it('keeps only the Legenda EN ones, refused by the language mode or not, in the order they came', () => {
    const releases = [release('b [Legenda EN]', [SCORE]), release('pt [Legenda PT-BR]'), release('sem marcador English-Sub'), release('a [LEGENDA EN]')]
    expect(englishReleasesOf(releases).map(({ title }) => title)).toEqual(['b [Legenda EN]', 'a [LEGENDA EN]'])
  })

  it.each(["Episode wasn't requested: 1x1", "Episode wasn't requested", 'Full season pack', 'Wrong season', 'Wrong episode'])('leaves out what is not just this episode: %s', (reason) => {
    expect(englishReleasesOf([release('x [Legenda EN]', [SCORE, reason])])).toEqual([])
  })
})
