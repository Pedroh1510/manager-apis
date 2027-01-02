// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeSonarrApi, type FakeSonarrOptions } from '../test/FakeSonarrApi.js'
import { FetchSonarrGateway, SonarrGatewayError, SonarrNotFoundError } from './sonarrGateway.js'

const opened: FakeSonarrApi[] = []
afterEach(async () => void (await Promise.all(opened.splice(0).map((api) => api.close()))))

async function gatewayOf(options: FakeSonarrOptions) {
  const api = await FakeSonarrApi.start(options)
  opened.push(api)
  return { api, gateway: new FetchSonarrGateway({ url: api.url, apiKey: 'k' }, undefined, () => new Date('2027-01-02T00:00:00Z')) }
}

const duke = { id: 7, title: 'Duke', sortTitle: 'duke', year: 2021, status: 'ended', seasons: [], seriesType: 'anime', runtime: 24 }
const candidate = { path: '/downloads/animesfhd/x/S02E01.mkv', size: 5, quality: { quality: { name: 'Unknown' } }, languages: [{ id: 0, name: 'Unknown' }] }
const source = { kind: 'folder', folder: '/downloads/animesfhd/x' } as const
const choice = { path: candidate.path, seriesId: 7, episodeIds: [113], declared: { quality: 'WEBDL-720p', language: 'Portuguese (Brazil)' } }
const WEBDL = { id: 5, name: 'WEBDL-720p', source: 'web', resolution: 720 }

describe('getSeriesNumbering', () => {
  it('gives the absolute numbers, the state and whether it is an anime series', async () => {
    const { gateway } = await gatewayOf({
      series: [duke],
      episodes: [
        { id: 113, seasonNumber: 2, episodeNumber: 1, absoluteEpisodeNumber: 13, title: 'Piscina', airDateUtc: '2023-07-01T00:00:00Z', hasFile: false, monitored: true, runtime: 25 },
        { id: 99, seasonNumber: 0, episodeNumber: 1, title: 'Extra', hasFile: true, monitored: false, runtime: 0 },
      ],
    })
    expect(await gateway.getSeriesNumbering(7)).toEqual({
      title: 'Duke', imdbId: null, isAnime: true,
      episodes: [
        { id: 113, seasonNumber: 2, episodeNumber: 1, absoluteNumber: 13, title: 'Piscina', state: 'missing', monitored: true, runtimeSeconds: 1500 },
        { id: 99, seasonNumber: 0, episodeNumber: 1, absoluteNumber: null, title: 'Extra', state: 'downloaded', monitored: false, runtimeSeconds: 1440 },
      ],
    })
    const unknown = await gatewayOf({ series: [{ ...duke, runtime: 0 }], episodes: [{ id: 113, seasonNumber: 2, episodeNumber: 1, title: 'Piscina', hasFile: false, monitored: true }] })
    expect((await unknown.gateway.getSeriesNumbering(7)).episodes[0].runtimeSeconds).toBeNull()
    await expect(gateway.getSeriesNumbering(8)).rejects.toBeInstanceOf(SonarrNotFoundError)
  })
})

describe('import with a declared quality and language', () => {
  it('sends what Sonarr calls them, over its own guess', async () => {
    const { api, gateway } = await gatewayOf({
      importCandidates: [candidate], commandId: 9,
      qualityDefinitions: [{ quality: { id: 1, name: 'SDTV' } }, { quality: WEBDL }],
      languages: [{ id: 18, name: 'Portuguese' }, { id: 30, name: 'Portuguese (Brazil)' }],
    })
    expect(await gateway.startManualImport(source, [choice])).toBe(9)
    expect(api.writes[0].body).toMatchObject({
      name: 'ManualImport', importMode: 'move',
      files: [{ path: candidate.path, seriesId: 7, episodeIds: [113], quality: { quality: WEBDL, revision: { version: 1, real: 0, isRepack: false } }, languages: [{ id: 30, name: 'Portuguese (Brazil)' }] }],
    })
  })

  it('sends nothing when Sonarr does not know the name', async () => {
    const { api, gateway } = await gatewayOf({ importCandidates: [candidate], qualityDefinitions: [{ quality: WEBDL }], languages: [] })
    await expect(gateway.startManualImport(source, [choice])).rejects.toBeInstanceOf(SonarrGatewayError)
    expect(api.writes).toEqual([])
  })
})
