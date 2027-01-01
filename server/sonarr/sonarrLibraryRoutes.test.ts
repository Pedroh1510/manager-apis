// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { callApp } from '../test/callApp.js'
import { FakeAnimeIdSource } from '../test/FakeAnimeIdSource.js'
import { FakeSonarrGateway, type FakeSonarrData } from '../test/FakeSonarrGateway.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'
import { SonarrLookupNotFoundError, SonarrRejectedError, SonarrSeriesExistsError } from './sonarrGateway.js'
import type { SeriesLookupResult } from './seriesLookup.js'

let app: TestApp | undefined

afterEach(async () => {
  await app?.close()
  app = undefined
})

function call(method: string, path: string, body?: unknown) {
  return callApp(app!, method, path, body)
}

async function withSonarr(data: FakeSonarrData = {}, animeIds = new FakeAnimeIdSource()): Promise<FakeSonarrGateway> {
  const gateway = new FakeSonarrGateway(data)
  app = await startTestApp({ sonarr: gateway, animeIds })
  return gateway
}

const HD_SUBTITLED_ID = 34
const addOptions = { qualityProfiles: [{ id: HD_SUBTITLED_ID, name: 'HD · Legenda pt-BR' }], rootFolders: [] }
const addBody = {
  tvdbId: 371980, resolution: 'hd', languageMode: 'subtitled', rootFolderPath: '/tv', seriesType: 'anime', monitor: 'lastSeason', searchForMissingEpisodes: false,
}
const severance: SeriesLookupResult = {
  tvdbId: 371980, title: 'Severance', year: 2022, status: 'continuing', network: null, overview: null, genres: [], remotePoster: null, seriesId: null,
}

const NEW_ROUTES: [string, string, unknown?][] = [
  ['GET', '/api/sonarr/lookup?term=x'],
  ['GET', '/api/sonarr/add-options'],
  ['POST', '/api/sonarr/series', addBody],
  ['GET', '/api/sonarr/missing'],
  ['POST', '/api/sonarr/episodes/search', { episodeIds: [60] }],
  ['POST', '/api/sonarr/missing/search'],
]

function expectInvalidBody(res: { status: number; body: string }, body: unknown): void {
  expect(res.status, JSON.stringify(body)).toBe(400)
  const { error } = JSON.parse(res.body)
  expect(error.startsWith('corpo inválido:')).toBe(true)
  expect(error).toContain(JSON.stringify(body))
}

describe('sonarr library routes', () => {
  it('lookup answers 200 with the gateway results', async () => {
    const gateway = await withSonarr({ lookup: [severance] })
    const res = await call('GET', '/api/sonarr/lookup?term=the%20wire')
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body)).toEqual([{ ...severance, isAnimation: false }])
    expect(gateway.calls).toEqual(['lookupSeries:the wire'])
  })

  it('lookup marks animation by genre or by the anime id list', async () => {
    const lookup = [
      { ...severance, tvdbId: 1, genres: ['Drama', 'Anime'] },
      { ...severance, tvdbId: 2, genres: ['Animation'] },
      { ...severance, tvdbId: 424536, genres: ['Adventure'] },
      { ...severance, tvdbId: 4, genres: ['Drama'] },
    ]
    await withSonarr({ lookup }, new FakeAnimeIdSource([[182255, { tvdbId: 424536, seasonNumber: 2 }]]))
    const items = JSON.parse((await call('GET', '/api/sonarr/lookup?term=x')).body) as { tvdbId: number; isAnimation: boolean }[]
    expect(items.map(({ tvdbId, isAnimation }) => [tvdbId, isAnimation])).toEqual([[1, true], [2, true], [424536, true], [4, false]])
  })

  it('blank lookup term returns 400 without calling sonarr', async () => {
    const gateway = await withSonarr()
    for (const [query, received] of [['', ''], ['?term=', ''], ['?term=%20%20', '  ']]) {
      const res = await call('GET', `/api/sonarr/lookup${query}`)
      expect(res.status, query).toBe(400)
      expect(JSON.parse(res.body)).toEqual({ error: `termo de busca vazio: recebido "${received}"` })
    }
    expect(gateway.calls).toEqual([])
  })

  it('add options tell what each profile means and leave out the ones without a mode', async () => {
    const rootFolders = [{ path: '/tv', freeSpace: 10 }]
    const qualityProfiles = [{ id: 1, name: 'Any' }, { id: 2, name: 'SD' }, { id: 6, name: 'HD - 720p/1080p' }, { id: 36, name: 'HD · Dublado' }]
    await withSonarr({ addOptions: { qualityProfiles, rootFolders } })
    const res = await call('GET', '/api/sonarr/add-options')
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body)).toEqual({
      rootFolders,
      languageProfiles: [
        { id: 1, resolution: 'any', languageMode: 'subtitled' },
        { id: 6, resolution: 'hd', languageMode: 'subtitled' },
        { id: 36, resolution: 'hd', languageMode: 'dubbed' },
      ],
    })
  })

  it('add series answers 201 with the new id', async () => {
    const gateway = await withSonarr({ addOptions, addedSeriesId: 7 })
    const res = await call('POST', '/api/sonarr/series', addBody)
    expect(res.status).toBe(201)
    expect(JSON.parse(res.body)).toEqual({ id: 7, warning: null, willRetry: false })
    expect(gateway.calls).toEqual(['readAddOptions', `addSeries:${JSON.stringify({
      tvdbId: 371980, rootFolderPath: '/tv', seriesType: 'anime', monitor: 'lastSeason', searchForMissingEpisodes: false, qualityProfileId: HD_SUBTITLED_ID,
    })}`])
  })

  it('invalid add bodies return 400 without calling sonarr', async () => {
    const gateway = await withSonarr()
    const invalid = [
      {}, { ...addBody, tvdbId: 0 }, { ...addBody, resolution: '4k' }, { ...addBody, languageMode: 'raw' }, { ...addBody, rootFolderPath: '' },
      { ...addBody, seriesType: 'movie' }, { ...addBody, monitor: 'pilot' }, { ...addBody, searchForMissingEpisodes: 'sim' },
    ]
    for (const body of invalid) expectInvalidBody(await call('POST', '/api/sonarr/series', body), body)
    expect(gateway.calls).toEqual([])
  })

  it('add series maps missing, duplicate and rejected to 404, 409 and 422', async () => {
    const cases: [Error, number, string][] = [
      [new SonarrLookupNotFoundError(999), 404, 'série tvdb 999 não encontrada no Sonarr'],
      [new SonarrSeriesExistsError(371980), 409, 'série 371980 já está na biblioteca'],
      [new SonarrRejectedError(['Invalid path', 'Other']), 422, 'Sonarr recusou: Invalid path; Other'],
    ]
    for (const [writeError, status, error] of cases) {
      await withSonarr({ addOptions, writeError })
      const res = await call('POST', '/api/sonarr/series', addBody)
      expect(res.status, error).toBe(status)
      expect(JSON.parse(res.body)).toEqual({ error })
      await app!.close()
      app = undefined
    }
  })

  it('missing answers 200 for the asked page', async () => {
    const page = { page: 2, pageSize: 20, totalRecords: 45, records: [] }
    const gateway = await withSonarr({ missing: page })
    const res = await call('GET', '/api/sonarr/missing?page=2')
    expect(res.status).toBe(200)
    expect(JSON.parse(res.body)).toEqual(page)
    expect(gateway.calls).toEqual(['listMissing:2'])
  })

  it('missing defaults to page 1 and rejects invalid pages', async () => {
    const gateway = await withSonarr()
    expect((await call('GET', '/api/sonarr/missing')).status).toBe(200)
    for (const page of ['0', 'x', '1.5']) {
      const res = await call('GET', `/api/sonarr/missing?page=${page}`)
      expect(res.status, page).toBe(400)
      expect(JSON.parse(res.body)).toEqual({ error: `página inválida: "${page}"` })
    }
    expect(gateway.calls).toEqual(['listMissing:1'])
  })

  it('missing passes the name filter, and a blank one is no filter', async () => {
    const gateway = await withSonarr()
    expect((await call('GET', '/api/sonarr/missing?page=2&nome=%20inazuma%20')).status).toBe(200)
    expect((await call('GET', '/api/sonarr/missing?nome=%20%20')).status).toBe(200)
    expect((await call('GET', '/api/sonarr/missing?nome=a&nome=b')).status).toBe(400)
    expect(gateway.calls).toEqual(['listMissing:2:{"seriesName":"inazuma"}', 'listMissing:1'])
  })

  it('missing passes the "Sem lançamento" filter and the sort, and rejects unknown values', async () => {
    const gateway = await withSonarr()
    expect((await call('GET', '/api/sonarr/missing?semLancamento=1&ordem=busca-antiga')).status).toBe(200)
    expect((await call('GET', '/api/sonarr/missing?ordem=busca-recente')).status).toBe(200)
    const badFilter = await call('GET', '/api/sonarr/missing?semLancamento=talvez')
    expect(badFilter.status).toBe(400)
    expect(JSON.parse(badFilter.body)).toEqual({ error: 'filtro semLancamento inválido: esperado "1", recebido "talvez"' })
    const badSort = await call('GET', '/api/sonarr/missing?ordem=nome')
    expect(badSort.status).toBe(400)
    expect(JSON.parse(badSort.body)).toEqual({ error: 'ordem inválida: esperado busca-recente|busca-antiga, recebido "nome"' })
    expect(gateway.calls).toEqual(['listMissing:1:{"onlyWithoutRelease":true,"sort":"searchedFirst"}', 'listMissing:1:{"sort":"searchedLast"}'])
  })

  it('bulk episode search answers 202 and rejects invalid bodies', async () => {
    const gateway = await withSonarr()
    expect((await call('POST', '/api/sonarr/episodes/search', { episodeIds: [60, 59] })).status).toBe(202)
    for (const body of [{}, { episodeIds: [] }, { episodeIds: ['a'] }]) {
      expectInvalidBody(await call('POST', '/api/sonarr/episodes/search', body), body)
    }
    expect(gateway.calls).toEqual(['searchEpisodes:[60,59]'])
  })

  it('search all missing answers 202', async () => {
    const gateway = await withSonarr()
    expect((await call('POST', '/api/sonarr/missing/search')).status).toBe(202)
    expect(gateway.calls).toEqual(['searchAllMissing'])
  })

  it('every new route answers 503 when sonarr is off', async () => {
    app = await startTestApp()
    for (const [method, path, body] of NEW_ROUTES) {
      const res = await call(method, path, body)
      expect(res.status, `${method} ${path}`).toBe(503)
      expect(JSON.parse(res.body)).toEqual({ error: 'Sonarr não configurado (SONARR_URL ausente)' })
    }
  })

  it('every new route answers 502 when sonarr fails', async () => {
    const failWith = 'Sonarr indisponível em http://sonarr:8989: timeout'
    await withSonarr({ failWith })
    for (const [method, path, body] of NEW_ROUTES) {
      const res = await call(method, path, body)
      expect(res.status, `${method} ${path}`).toBe(502)
      expect(JSON.parse(res.body)).toEqual({ error: failWith })
    }
  })
})
