// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeSonarrApi, type FakeSonarrOptions } from '../test/FakeSonarrApi.js'
import {
  FetchSonarrGateway,
  SonarrGatewayError,
  SonarrLookupNotFoundError,
  SonarrRejectedError,
  SonarrSeriesExistsError,
} from './sonarrGateway.js'
import { LOOKUP_TTL_MS } from './seriesLookup.js'
import type { RawMissingEpisode, RawMissingPage } from './missingEpisodes.js'
import type { AddSeriesInput, RawLookupSeries } from './seriesLookup.js'

let sonarr: FakeSonarrApi | undefined

afterEach(async () => {
  await sonarr?.close()
  sonarr = undefined
})

async function gatewayFor(options: FakeSonarrOptions, now?: () => Date) {
  sonarr = await FakeSonarrApi.start(options)
  return new FetchSonarrGateway({ url: sonarr.url, apiKey: 'k3y' }, undefined, now)
}

const wire: RawLookupSeries = {
  id: 1, tvdbId: 79126, title: 'The Wire', year: 2002, status: 'ended', network: 'HBO', overview: 'Baltimore.',
  genres: ['Crime'], remotePoster: 'https://artworks.thetvdb.com/wire.jpg', seasons: [], images: [],
}
const severance: RawLookupSeries = {
  tvdbId: 371980, title: 'Severance', year: 2022, status: 'continuing', genres: ['Drama'],
  seasons: [{ seasonNumber: 1, monitored: true }], images: [{ coverType: 'poster', remoteUrl: 'https://x/p.jpg' }],
}
const addInput: AddSeriesInput = {
  tvdbId: 371980, qualityProfileId: 4, rootFolderPath: '/tv', seriesType: 'standard', monitor: 'lastSeason', searchForMissingEpisodes: false,
}

describe('FetchSonarrGateway library', () => {
  it('lookup normalizes results and marks library series', async () => {
    const gateway = await gatewayFor({ lookup: [wire, severance] })
    const results = await gateway.lookupSeries('the wire')

    expect(sonarr!.requests[0].url).toBe('/api/v3/series/lookup?term=the+wire')
    expect(results).toEqual([
      { tvdbId: 79126, title: 'The Wire', year: 2002, status: 'ended', network: 'HBO', overview: 'Baltimore.', genres: ['Crime'], remotePoster: 'https://artworks.thetvdb.com/wire.jpg', seriesId: 1 },
      { tvdbId: 371980, title: 'Severance', year: 2022, status: 'continuing', network: null, overview: null, genres: ['Drama'], remotePoster: null, seriesId: null },
    ])
  })

  it('the same term answers from the cache for 10 minutes', async () => {
    const clock = { now: Date.UTC(2026, 11, 31, 12) }
    const gateway = await gatewayFor({ lookup: [severance] }, () => new Date(clock.now))
    const first = await gateway.lookupSeries('One Piece')
    clock.now += LOOKUP_TTL_MS - 1
    expect(await gateway.lookupSeries('  one   PIECE ')).toEqual(first)
    expect(sonarr!.requests).toHaveLength(1)

    clock.now += 1
    await gateway.lookupSeries('one piece')
    expect(LOOKUP_TTL_MS).toBe(10 * 60 * 1000)
    expect(sonarr!.requests).toHaveLength(2)
  })

  it('terms that differ only by an accent or a dakuten are separate lookups', async () => {
    const gateway = await gatewayFor({ lookup: [] })
    for (const term of ['か', 'が']) await gateway.lookupSeries(term)
    expect(sonarr!.requests).toHaveLength(2)
  })

  it('adding or deleting a series drops the cached lookups, which say what is in the library', async () => {
    const gateway = await gatewayFor({ lookup: [severance], addResponse: { id: 7 } })
    const lookups = () => sonarr!.requests.filter(({ url }) => url.endsWith('/series/lookup?term=severance')).length
    await gateway.lookupSeries('severance')
    await gateway.addSeries(addInput)
    await gateway.lookupSeries('severance')
    expect(lookups()).toBe(2)

    await gateway.deleteSeries(7)
    await gateway.lookupSeries('severance')
    expect(lookups()).toBe(3)
  })

  it('add options keep only ids, names, paths and free space', async () => {
    const gateway = await gatewayFor({
      qualityProfiles: [{ id: 1, name: 'Any', cutoff: 3, items: [] }],
      rootFolders: [{ path: '/tv', freeSpace: 10, accessible: true, id: 1 } as never],
    })
    expect(await gateway.readAddOptions()).toEqual({ qualityProfiles: [{ id: 1, name: 'Any' }], rootFolders: [{ path: '/tv', freeSpace: 10 }] })
  })

  it('add series rebuilds the body from the tvdb lookup', async () => {
    const gateway = await gatewayFor({ lookup: [wire, severance], addResponse: { id: 7, title: 'Severance' } })
    const id = await gateway.addSeries(addInput)

    expect(id).toBe(7)
    expect(sonarr!.requests[0]).toMatchObject({ method: 'GET', url: '/api/v3/series/lookup?term=tvdb%3A371980' })
    expect(sonarr!.writes).toEqual([expect.objectContaining({
      method: 'POST',
      url: '/api/v3/series',
      body: {
        title: 'Severance', tvdbId: 371980, seasons: severance.seasons, images: severance.images,
        qualityProfileId: 4, rootFolderPath: '/tv', seriesType: 'standard', seasonFolder: true, monitored: true,
        addOptions: { monitor: 'lastSeason', searchForMissingEpisodes: false },
      },
    })])
  })

  it('unknown tvdb id throws without posting', async () => {
    const gateway = await gatewayFor({ lookup: [wire] })
    const failure = gateway.addSeries({ ...addInput, tvdbId: 999 })
    await expect(failure).rejects.toThrow(SonarrLookupNotFoundError)
    await expect(failure).rejects.toThrow('série tvdb 999 não encontrada no Sonarr')
    expect(sonarr!.writes).toEqual([])
  })

  it('sonarr validation errors become duplicate or rejected errors', async () => {
    const exists = [{ errorCode: 'SeriesExistsValidator', errorMessage: 'This series has already been added' }]
    let gateway = await gatewayFor({ lookup: [{ ...wire, id: undefined }], addStatus: 400, addResponse: exists })
    const duplicate = gateway.addSeries({ ...addInput, tvdbId: 79126 })
    await expect(duplicate).rejects.toThrow(SonarrSeriesExistsError)
    await expect(duplicate).rejects.toThrow('série 79126 já está na biblioteca')
    await sonarr!.close()

    const rejected = [{ errorCode: 'RootFolderValidator', errorMessage: 'Invalid path' }, { errorCode: 'X', errorMessage: 'Other' }]
    gateway = await gatewayFor({ lookup: [severance], addStatus: 400, addResponse: rejected })
    const refused = gateway.addSeries(addInput)
    await expect(refused).rejects.toThrow(SonarrRejectedError)
    await expect(refused).rejects.toThrow('Sonarr recusou: Invalid path; Other')
  })

  it('missing asks for one page of monitored episodes, newest first', async () => {
    const missing: RawMissingPage = {
      page: 2, pageSize: 20, totalRecords: 45,
      records: [{ id: 60, seriesId: 1, seasonNumber: 5, episodeNumber: 10, title: '-30-', airDateUtc: '2008-03-10T01:00:00Z', series: { title: 'The Wire' } }],
    }
    const gateway = await gatewayFor({ missing })
    const page = await gateway.listMissing(2)

    const url = new URL(sonarr!.requests.find((request) => request.url.includes('/wanted/missing'))!.url, 'http://fake')
    expect(url.pathname).toBe('/api/v3/wanted/missing')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page: '2', pageSize: '20', includeSeries: 'true', monitored: 'true', sortKey: 'airDateUtc', sortDirection: 'descending',
    })
    expect(page).toEqual({
      page: 2, pageSize: 20, totalRecords: 45,
      records: [{ episodeId: 60, seriesId: 1, seriesTitle: 'The Wire', seasonNumber: 5, episodeNumber: 10, title: '-30-', airDateUtc: '2008-03-10T01:00:00Z', lastSearchTime: null, isWithoutRelease: false }],
    })
  })

  const missingOf = (id: number, title: string): RawMissingEpisode => ({
    id, seriesId: 1, seasonNumber: 1, episodeNumber: id, title: `Ep ${id}`, series: { title },
  })
  const range = (from: number, count: number, title: string) => Array.from({ length: count }, (_, index) => missingOf(from + index, title))

  it('missing by name ignores case and accents and pages the filtered episodes', async () => {
    const gateway = await gatewayFor({ missingEpisodes: [...range(1, 30, 'The Wire'), ...range(101, 25, 'Pokémon'), missingOf(200, 'Bleach')] })
    const first = await gateway.listMissing(1, { seriesName: ' POKEMON ' })
    expect(first).toMatchObject({ page: 1, pageSize: 20, totalRecords: 25 })
    expect(first.records.map((episode) => episode.episodeId)).toEqual(Array.from({ length: 20 }, (_, index) => 101 + index))

    const second = await gateway.listMissing(2, { seriesName: 'pokémon' })
    expect(second).toMatchObject({ page: 2, pageSize: 20, totalRecords: 25 })
    expect(second.records.map((episode) => episode.episodeId)).toEqual([121, 122, 123, 124, 125])
  })

  it('missing by name lists the ids of every filtered episode, not only the page', async () => {
    const gateway = await gatewayFor({ missingEpisodes: [missingOf(1, 'The Wire'), ...range(101, 25, 'Pokémon')] })
    const page = await gateway.listMissing(2, { seriesName: 'pokemon' })
    expect(page.filteredEpisodeIds).toEqual(Array.from({ length: 25 }, (_, index) => 101 + index))
  })

  it('missing by name reads every sonarr page, monitored and newest first', async () => {
    const gateway = await gatewayFor({ missingEpisodes: [...range(1, 1000, 'The Wire'), missingOf(5000, 'Bleach')] })
    expect((await gateway.listMissing(1, { seriesName: 'bleach' })).records.map((episode) => episode.episodeId)).toEqual([5000])
    const queries = sonarr!.requests.filter((request) => request.url.includes('/wanted/missing')).map((request) => Object.fromEntries(new URL(request.url, 'http://fake').searchParams))
    const common = { pageSize: '1000', includeSeries: 'true', monitored: 'true', sortKey: 'airDateUtc', sortDirection: 'descending' }
    expect(queries).toEqual([{ page: '1', ...common }, { page: '2', ...common }])
  })

  it('missing by name without a match is an empty page', async () => {
    const gateway = await gatewayFor({ missingEpisodes: [missingOf(1, 'The Wire')] })
    expect(await gateway.listMissing(1, { seriesName: 'bleach' })).toEqual({ page: 1, pageSize: 20, totalRecords: 0, records: [], filteredEpisodeIds: [] })
  })

  it('bulk episode search sends one EpisodeSearch command', async () => {
    const gateway = await gatewayFor({})
    await gateway.searchEpisodes([60, 59])
    expect(sonarr!.writes).toEqual([expect.objectContaining({ method: 'POST', url: '/api/v3/command', body: { name: 'EpisodeSearch', episodeIds: [60, 59] } })])
  })

  it('search all missing sends a MissingEpisodeSearch command', async () => {
    const gateway = await gatewayFor({})
    await gateway.searchAllMissing()
    expect(sonarr!.writes).toEqual([expect.objectContaining({ method: 'POST', url: '/api/v3/command', body: { name: 'MissingEpisodeSearch', monitored: true } })])
  })

  it('an upstream 500 becomes a gateway error', async () => {
    const gateway = await gatewayFor({ failStatus: 500 })
    const failure = gateway.searchEpisodes([1])
    await expect(failure).rejects.toThrow(SonarrGatewayError)
    await expect(failure).rejects.toThrow(`Sonarr indisponível em ${sonarr!.url}: HTTP 500 em /wanted/missing`)
    await expect(gateway.listMissing(1)).rejects.toThrow(SonarrGatewayError)
  })
})
