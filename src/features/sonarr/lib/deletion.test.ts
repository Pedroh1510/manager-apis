import { describe, expect, it } from 'vitest'
import { describeDeletion } from './deletion'
import type { EpisodeDetail, SeriesDetail } from '../services/types'

const MIB = 1024 ** 2
const episode = (id: number, episodeNumber: number, file: EpisodeDetail['file']): EpisodeDetail => ({
  id, episodeNumber, title: `E${id}`, airDateUtc: null, state: file ? 'downloaded' : 'missing', monitored: true, file,
})
const season = (seasonNumber: number, episodes: EpisodeDetail[]) => ({ seasonNumber, monitored: true, episodeFileCount: 0, episodeCount: 0, episodes })
const double = { id: 502, size: 700 * MIB }
const wire: SeriesDetail = {
  id: 1, tvdbId: null, imdbId: null, title: 'The Wire', alternateTitles: [], year: 2002, status: 'ended', network: 'HBO', overview: '', sizeOnDisk: 0, episodeFileCount: 0, episodeCount: 0,
  seasons: [
    season(2, [episode(21, 1, { id: 601, size: 100 * MIB })]),
    season(1, [episode(11, 1, { id: 501, size: 300 * MIB }), episode(12, 2, double), episode(13, 3, double), episode(14, 4, null)]),
  ],
}

describe('describeDeletion', () => {
  it('describes one episode', () => {
    expect(describeDeletion(wire, { kind: 'episode', episodeId: 11 })).toEqual({ name: 'The Wire S01E01', episodeCount: 1, size: 300 * MIB })
  })

  it('names every episode stored in the same file and counts its size once', () => {
    expect(describeDeletion(wire, { kind: 'episode', episodeId: 12 })).toEqual({ name: 'The Wire S01E02 + S01E03', episodeCount: 2, size: 700 * MIB })
  })

  it('describes a season with only the episodes that have a file', () => {
    expect(describeDeletion(wire, { kind: 'season', seasonNumber: 1 })).toEqual({ name: 'The Wire Temporada 1', episodeCount: 3, size: 1000 * MIB })
  })

  it('describes the whole series', () => {
    expect(describeDeletion(wire, { kind: 'series' })).toEqual({ name: 'The Wire', episodeCount: 4, size: 1100 * MIB })
  })
})
