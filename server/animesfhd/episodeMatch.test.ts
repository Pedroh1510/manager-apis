// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { NumberedEpisode, SeriesNumbering } from '../sonarr/seriesNumbering.js'
import { matchEpisodes } from './episodeMatch.js'

const video = (episode: number, season = 1) => ({ id: `afhd:1:${season}${episode}`, title: `Episódio ${episode}`, season, episode })
const sonarrEpisode = (id: number, seasonNumber: number, episodeNumber: number, absoluteNumber: number | null = null): NumberedEpisode => ({
  id, seasonNumber, episodeNumber, absoluteNumber, title: `E${id}`, state: 'missing', monitored: true, runtimeSeconds: 1440,
})
/** Three seasons of 12, as Sonarr has Duke of Death. */
const dukeEpisodes = Array.from({ length: 36 }, (_, index) => sonarrEpisode(100 + index, Math.floor(index / 12) + 1, (index % 12) + 1, index + 1))
const numbering = (isAnime: boolean, episodes: NumberedEpisode[]): SeriesNumbering => ({ title: 'Duke', imdbId: null, isAnime, episodes })
const codes = (matches: ReturnType<typeof matchEpisodes>) =>
  matches.map(({ number, episode }) => `${number}→${episode ? `${episode.seasonNumber}x${episode.episodeNumber}` : 'nada'}`)

describe('matchEpisodes', () => {
  it('uses the absolute number in an anime series', () => {
    expect(codes(matchEpisodes([video(1), video(13), video(36)], numbering(true, dukeEpisodes)))).toEqual(['1→1x1', '13→2x1', '36→3x12'])
  })

  it('trusts the absolute number over the order', () => {
    const shifted = [sonarrEpisode(1, 1, 1, 2), sonarrEpisode(2, 1, 2, 3)]
    expect(codes(matchEpisodes([video(2), video(4)], numbering(true, shifted)))).toEqual(['2→1x1', '4→nada'])
  })

  it('uses the order, without the specials, in any other series', () => {
    const episodes = [sonarrEpisode(9, 0, 1), sonarrEpisode(3, 2, 1), sonarrEpisode(1, 1, 1), sonarrEpisode(2, 1, 2)]
    expect(codes(matchEpisodes([video(1), video(3), video(4)], numbering(false, episodes)))).toEqual(['1→1x1', '3→2x1', '4→nada'])
  })

  it('uses the order when Sonarr has no absolute number for the anime yet', () => {
    expect(codes(matchEpisodes([video(2)], numbering(true, [sonarrEpisode(1, 1, 1), sonarrEpisode(2, 1, 2)])))).toEqual(['2→1x2'])
  })

  it('a hole in the entry does not shift the next episodes', () => {
    expect(codes(matchEpisodes([video(1), video(3)], numbering(false, dukeEpisodes)))).toEqual(['1→1x1', '3→1x3'])
  })

  it('counts on through the seasons when the entry has more than one', () => {
    expect(codes(matchEpisodes([video(1, 2), video(2, 1), video(1, 1)], numbering(true, dukeEpisodes)))).toEqual(['1→1x1', '2→1x2', '3→1x3'])
  })

  it('leaves out the specials of the entry and repeated numbers', () => {
    expect(codes(matchEpisodes([video(1, 0), video(1), { ...video(1), id: 'afhd:1:9' }], numbering(true, dukeEpisodes)))).toEqual(['1→1x1'])
  })
})
