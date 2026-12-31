// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { LibrarySeries } from '../sonarr/seriesDetail.js'
import type { AnimeIdMap } from './animeIdList.js'
import { findSituations } from './sonarrSituation.js'

const NO_IDS: AnimeIdMap = new Map()
const season = (seasonNumber: number, monitored = true) => ({ seasonNumber, monitored })
const anime = (id: number, title: string, titleEnglish: string | null = null) => ({ id, title, titleEnglish })

const banner: LibrarySeries = { id: 7, tvdbId: 72025, titles: ['Crest of the Stars'], seasons: [season(0, false), season(1), season(2, false), season(3)] }
const shangriLa: LibrarySeries = { id: 8, tvdbId: 415677, titles: ['Shangri-La Frontier'], seasons: [season(1), season(2)] }
const munchkin: LibrarySeries = { id: 9, tvdbId: 460001, titles: ['Otherworldly Munchkin', 'Isekai Munchkin: Saikyou'], seasons: [season(1)] }
const LIBRARY = [banner, shangriLa, munchkin]

const withIds = (seasonNumber: number, tvdbId = 72025): AnimeIdMap => new Map([[1, { tvdbId, seasonNumber }]])
const situationOf = (item: ReturnType<typeof anime>, ids: AnimeIdMap = NO_IDS) => findSituations([item], ids, LIBRARY)[item.id]

describe('findSituations by the id list', () => {
  it('monitored season, third one included, is in Sonarr', () => {
    expect(situationOf(anime(1, 'Seikai no Senki II'), withIds(3))).toEqual({ kind: 'inSonarr', seriesId: 7, seasonNumber: 3 })
  })

  it('unmonitored season', () => {
    expect(situationOf(anime(1, 'Seikai no Senki'), withIds(2))).toEqual({ kind: 'seasonUnmonitored', seriesId: 7, seasonNumber: 2 })
  })

  it('season Sonarr does not list yet', () => {
    expect(situationOf(anime(1, 'Seikai no Senki IV'), withIds(4))).toEqual({ kind: 'seasonUnlisted', seriesId: 7, seasonNumber: 4 })
  })

  it('series that is not in the library is outside, even when a title matches another series', () => {
    expect(situationOf(anime(1, 'Shangri-La Frontier'), withIds(1, 5))).toBeUndefined()
  })
})

describe('findSituations by title', () => {
  it.each([
    'Shangri-La Frontier 3rd Season', 'Shangri-La Frontier Season 3', 'shangri la frontier: Part 2', 'Shangri-La Frontier 2nd Season Part 2', 'Shangri-La Frontier Cour 2',
  ])('"%s" is probable without its season suffix', (title) => {
    expect(situationOf(anime(2, title))).toEqual({ kind: 'probable', seriesId: 8 })
  })

  it('compares the english title and the alternate titles of Sonarr', () => {
    expect(situationOf(anime(2, 'Kusoge Hunter', 'Shangri-La Frontier'))).toEqual({ kind: 'probable', seriesId: 8 })
    expect(situationOf(anime(3, 'Isekai Munchkin - Saikyou'))).toEqual({ kind: 'probable', seriesId: 9 })
  })

  it('a different title is outside', () => {
    expect(situationOf(anime(4, 'Shangri-La'))).toBeUndefined()
  })

  it('titles left without letters or digits never match each other', () => {
    const symbols: LibrarySeries = { id: 10, tvdbId: 1, titles: ['!!!', 'Season 2'], seasons: [season(1)] }
    expect(findSituations([anime(5, '???', 'Season 1')], NO_IDS, [symbols])).toEqual({})
  })

  it('japanese titles are compared, not dropped', () => {
    const japanese: LibrarySeries = { id: 11, tvdbId: 2, titles: ['葬送のフリーレン'], seasons: [season(1)] }
    expect(findSituations([anime(6, '葬送のフリーレン'), anime(7, '薬屋のひとりごと')], NO_IDS, [japanese])).toEqual({ 6: { kind: 'probable', seriesId: 11 } })
  })
})
