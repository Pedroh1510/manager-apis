// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeSonarrApi } from '../test/FakeSonarrApi.js'
import type { RawMissingEpisode } from './missingEpisodes.js'
import type { RawEpisode } from './seriesDetail.js'
import { FetchSonarrGateway } from './sonarrGateway.js'

const NOW = new Date('2027-01-01T12:00:00Z')
const AIRED = '2020-01-01T00:00:00Z'
const FUTURE = '2027-01-08T00:00:00Z'

type Episode = RawEpisode & { seriesId: number }

const episode = (id: number, seasonNumber: number, changes: Partial<Episode> = {}): Episode => ({
  id, seriesId: 142, seasonNumber, episodeNumber: id, title: `Ep ${id}`, airDateUtc: AIRED, hasFile: false, monitored: true, ...changes,
})

/** What Sonarr's `/wanted/missing` lists: monitored, aired and without a file. */
const missingAmong = (episodes: Episode[]): RawMissingEpisode[] =>
  episodes.filter(({ hasFile, monitored, airDateUtc }) => !hasFile && monitored && airDateUtc !== undefined && new Date(airDateUtc) <= NOW)

let sonarr: FakeSonarrApi | undefined

afterEach(async () => {
  await sonarr?.close()
  sonarr = undefined
})

/** The commands Sonarr receives when `askedIds` are searched in a library with `episodes`. */
async function commandsFor(episodes: Episode[], askedIds: number[]): Promise<unknown[]> {
  sonarr = await FakeSonarrApi.start({ episodes, missingEpisodes: missingAmong(episodes) })
  await new FetchSonarrGateway({ url: sonarr.url, apiKey: 'k3y' }, undefined, () => NOW).searchEpisodes(askedIds)
  return sonarr.writes.map(({ body }) => body)
}

const season = (seasonNumber: number, seriesId = 142) => ({ name: 'SeasonSearch', seriesId, seasonNumber })
const single = (...episodeIds: number[]) => ({ name: 'EpisodeSearch', episodeIds })

describe('searchEpisodes and whole seasons', () => {
  it('searches a wholly missing season as a season, not by episode', async () => {
    expect(await commandsFor([episode(1, 2), episode(2, 2)], [2, 1])).toEqual([season(2)])
  })

  it('splits by season and series without asking for an episode twice', async () => {
    const episodes = [
      episode(1, 1), episode(2, 1),
      episode(3, 2), episode(4, 2, { hasFile: true }),
      episode(5, 1, { seriesId: 141 }), episode(6, 1, { seriesId: 141 }),
    ]
    expect(await commandsFor(episodes, [1, 2, 3, 5, 6])).toEqual([season(1), season(1, 141), single(3)])
  })

  it.each([
    ['an episode has a file', episode(3, 2, { hasFile: true })],
    ['an unmonitored episode has a file', episode(3, 2, { hasFile: true, monitored: false })],
    ['an episode has not aired', episode(3, 2, { airDateUtc: FUTURE })],
    ['an unmonitored episode has not aired', episode(3, 2, { airDateUtc: FUTURE, monitored: false })],
    ['an episode has no air date', episode(3, 2, { airDateUtc: undefined })],
    ['a missing episode was not asked for', episode(3, 2)],
  ])('keeps searching by episode when %s', async (_, other) => {
    expect(await commandsFor([episode(1, 2), episode(2, 2), other], [1, 2])).toEqual([single(1, 2)])
  })

  it('ignores an aired unmonitored episode without a file', async () => {
    expect(await commandsFor([episode(1, 2), episode(2, 2), episode(3, 2, { monitored: false })], [1, 2])).toEqual([season(2)])
  })

  it('keeps specials by episode, since they do not come in a season pack', async () => {
    expect(await commandsFor([episode(1, 0), episode(2, 0)], [1, 2])).toEqual([single(1, 2)])
  })

  it('keeps by episode the ones that are no longer in the missing list', async () => {
    expect(await commandsFor([episode(1, 2), episode(2, 2)], [1, 2, 99])).toEqual([season(2), single(99)])
  })

  it('does not read the episodes of a series when part of the season was asked for', async () => {
    await commandsFor([episode(1, 2), episode(2, 2)], [1])
    expect(sonarr!.requests.filter(({ url }) => url.startsWith('/api/v3/episode?'))).toEqual([])
  })
})
