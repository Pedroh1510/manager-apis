// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeSonarrApi, type FakeSonarrOptions } from '../test/FakeSonarrApi.js'
import type { RawMissingEpisode } from './missingEpisodes.js'
import { FetchSonarrGateway } from './sonarrGateway.js'

const NOW = new Date('2027-01-01T12:00:00Z')
let sonarr: FakeSonarrApi | undefined

afterEach(async () => {
  await sonarr?.close()
  sonarr = undefined
})

async function gatewayFor(options: FakeSonarrOptions) {
  sonarr = await FakeSonarrApi.start(options)
  return new FetchSonarrGateway({ url: sonarr.url, apiKey: 'k3y' }, undefined, () => NOW)
}

const missingOf = (id: number, title: string, lastSearchTime?: string): RawMissingEpisode => ({
  id, seriesId: 1, seasonNumber: 1, episodeNumber: id, title: `Ep ${id}`, airDateUtc: '2026-12-01T12:00:00Z', monitored: true, hasFile: false, lastSearchTime, series: { title },
})
const EPISODES = [
  missingOf(1, 'Bleach', '2026-12-20T00:00:00Z'),
  missingOf(2, 'Bleach'),
  missingOf(3, 'Inazuma Eleven', '2026-12-30T00:00:00Z'),
  missingOf(4, 'Inazuma Eleven', '2026-12-10T00:00:00Z'),
]
const queued = (episodeId: number) => ({ title: 'release', size: 1, seriesId: 1, episodeId, status: 'downloading' })
const idsOf = (page: { records: { episodeId: number }[] }) => page.records.map(({ episodeId }) => episodeId)

describe('FetchSonarrGateway.listMissing: Sem lançamento', () => {
  it('tells for each episode the last search and whether it is without a release', async () => {
    const gateway = await gatewayFor({ missingEpisodes: EPISODES, queue: [queued(4)] })
    const { records } = await gateway.listMissing(1)
    expect(records.map(({ episodeId, lastSearchTime, isWithoutRelease }) => [episodeId, lastSearchTime, isWithoutRelease])).toEqual([
      [1, '2026-12-20T00:00:00Z', true],
      [2, null, false],
      [3, '2026-12-30T00:00:00Z', true],
      [4, '2026-12-10T00:00:00Z', false],
    ])
  })

  it('reads the queue of every series', async () => {
    const gateway = await gatewayFor({ missingEpisodes: EPISODES })
    await gateway.listMissing(1)
    expect(sonarr!.requests.map(({ url }) => url)).toContain('/api/v3/queue/details')
  })

  it('filters by the mark, alone or with the name, and lists every matching id', async () => {
    const gateway = await gatewayFor({ missingEpisodes: EPISODES, queue: [queued(4)] })
    expect(await gateway.listMissing(1, { onlyWithoutRelease: true })).toMatchObject({ totalRecords: 2, filteredEpisodeIds: [1, 3] })
    expect(await gateway.listMissing(1, { onlyWithoutRelease: true, seriesName: 'inazuma' })).toMatchObject({ totalRecords: 1, filteredEpisodeIds: [3] })
  })

  it('sorts by the last search either way, with the never searched last', async () => {
    const gateway = await gatewayFor({ missingEpisodes: EPISODES })
    expect(idsOf(await gateway.listMissing(1, { sort: 'searchedLast' }))).toEqual([3, 1, 4, 2])
    expect(idsOf(await gateway.listMissing(1, { sort: 'searchedFirst' }))).toEqual([4, 1, 3, 2])
  })

  it('sorts the whole list before paging, and a sort alone is no filter', async () => {
    const old = Array.from({ length: 20 }, (_, index) => missingOf(100 + index, 'Bleach', '2026-12-01T00:00:00Z'))
    const gateway = await gatewayFor({ missingEpisodes: [...old, missingOf(3, 'Bleach', '2026-12-30T00:00:00Z')] })
    const first = await gateway.listMissing(1, { sort: 'searchedLast' })
    expect(idsOf(first)[0]).toBe(3)
    expect(first.totalRecords).toBe(21)
    expect(first).not.toHaveProperty('filteredEpisodeIds')
    expect(idsOf(await gateway.listMissing(2, { sort: 'searchedLast' }))).toEqual([119])
  })
})
