// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import type { SeriesDetail } from '../sonarr/seriesDetail.js'
import { callApp } from '../test/callApp.js'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import { FakeSonarrGateway } from '../test/FakeSonarrGateway.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'

const PATH = '/api/lingarr/series/1'
const NOT_SYNCED = 'The Wire ainda não foi sincronizada no Lingarr'
const wire: SeriesDetail = {
  id: 1, title: 'The Wire', alternateTitles: [], year: 2002, status: 'ended', network: 'HBO', overview: '', sizeOnDisk: 0,
  episodeFileCount: 0, episodeCount: 0, seasons: [],
}

let app: TestApp | undefined

afterEach(async () => {
  await app?.close()
  app = undefined
})

async function call(method: string, path: string, body?: unknown) {
  const res = await callApp(app!, method, path, body)
  return { status: res.status, body: JSON.parse(res.body) as unknown }
}

const sonarrWithWire = () => new FakeSonarrGateway({ details: { 1: wire } })

describe('/api/lingarr', () => {
  it('answers 503 when lingarr or sonarr is not configured', async () => {
    app = await startTestApp({ sonarr: sonarrWithWire() })
    expect(await call('GET', PATH)).toEqual({ status: 503, body: { error: 'Lingarr não configurado (LINGARR_URL ausente)' } })
    await app.close()
    app = await startTestApp({ lingarr: new FakeLingarrGateway() })
    expect(await call('GET', PATH)).toEqual({ status: 503, body: { error: 'Sonarr não configurado (SONARR_URL ausente)' } })
  })

  it('reads the state of a series by its sonarr id', async () => {
    for (const [isTranslated, state] of [[true, 'on'], [false, 'off']] as const) {
      app = await startTestApp({ sonarr: sonarrWithWire(), lingarr: new FakeLingarrGateway({ translated: { 1: isTranslated } }) })
      expect(await call('GET', PATH)).toEqual({ status: 200, body: { state } })
      await app.close()
    }
    app = undefined
  })

  it('a series not synced yet is unavailable, not an error', async () => {
    app = await startTestApp({ sonarr: sonarrWithWire(), lingarr: new FakeLingarrGateway() })
    expect(await call('GET', PATH)).toEqual({ status: 200, body: { state: 'unavailable', message: NOT_SYNCED } })
    expect(await call('PUT', PATH, { enabled: true })).toEqual({ status: 409, body: { error: NOT_SYNCED } })
  })

  it('turns the translation on and off', async () => {
    const lingarr = new FakeLingarrGateway({ translated: { 1: false } })
    app = await startTestApp({ sonarr: sonarrWithWire(), lingarr })
    expect(await call('PUT', PATH, { enabled: true })).toEqual({ status: 200, body: { state: 'on' } })
    expect(await call('PUT', PATH, { enabled: false })).toEqual({ status: 200, body: { state: 'off' } })
    const series = { sonarrId: 1, title: 'The Wire' }
    expect(lingarr.writes).toEqual([{ series, isTranslated: true }, { series, isTranslated: false }])
  })

  it('rejects a bad id or body and an unknown series', async () => {
    const lingarr = new FakeLingarrGateway({ translated: { 1: false } })
    app = await startTestApp({ sonarr: sonarrWithWire(), lingarr })
    expect((await call('GET', '/api/lingarr/series/abc')).status).toBe(400)
    expect(await call('PUT', PATH, { enabled: 'sim' })).toEqual({
      status: 400, body: { error: 'corpo inválido: esperado { enabled: boolean }, recebido {"enabled":"sim"}' },
    })
    expect(await call('GET', '/api/lingarr/series/99')).toEqual({ status: 404, body: { error: 'série 99 não encontrada no Sonarr' } })
    expect(lingarr.writes).toEqual([])
  })

  it('a lingarr or sonarr failure answers 502 and is logged', async () => {
    const lingarrDown = 'Lingarr indisponível em http://lingarr:9876: timeout'
    app = await startTestApp({ sonarr: sonarrWithWire(), lingarr: new FakeLingarrGateway({ failWith: lingarrDown }) })
    expect(await call('GET', PATH)).toEqual({ status: 502, body: { error: lingarrDown } })
    expect(await call('PUT', PATH, { enabled: true })).toEqual({ status: 502, body: { error: lingarrDown } })
    expect(app.logLines.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({ msg: 'lingarr request failed', path: PATH, reason: lingarrDown }))
    await app.close()

    const sonarrDown = 'Sonarr indisponível em http://sonarr:8989: timeout'
    app = await startTestApp({ sonarr: new FakeSonarrGateway({ failWith: sonarrDown }), lingarr: new FakeLingarrGateway() })
    expect(await call('GET', PATH)).toEqual({ status: 502, body: { error: sonarrDown } })
  })
})
