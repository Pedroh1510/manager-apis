// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { TranslationNotFoundError, TranslationStateError, type TranslationRequest } from '../lingarr/translationRequests.js'
import { callApp } from '../test/callApp.js'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import type { HandledImport } from '../nothingToTranslate/handledImports.js'
import { InMemoryHandledImports } from '../test/InMemoryHandledImports.js'
import { FakeSonarrGateway } from '../test/FakeSonarrGateway.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'
import type { TranslatorStatus } from './translator.js'

const LINGARR_DOWN = 'Lingarr indisponível em http://lingarr:9876: timeout'

function request(overrides: Partial<TranslationRequest>): TranslationRequest {
  return {
    id: 1, episodeId: 70, title: 'Primal - S01E07 - Plague', targetLanguage: 'pt-BR', status: 'completed',
    createdAt: '2020-12-29T10:00:00Z', updatedAt: '2020-12-29T10:02:00Z', completedAt: '2020-12-29T10:02:00Z', errorMessage: null, ...overrides,
  }
}

let app: TestApp | undefined

afterEach(async () => {
  await app?.close()
  app = undefined
})

async function boot(gateways: Parameters<typeof startTestApp>[0]) {
  await app?.close()
  app = await startTestApp(gateways)
}

async function call(method: string, path: string) {
  const res = await callApp(app!, method, `/api/translations${path}`)
  return { status: res.status, body: res.body ? (JSON.parse(res.body) as unknown) : null }
}

describe('/api/translations', () => {
  it('answers 503 everywhere without lingarr', async () => {
    await boot({})
    for (const [method, path] of [['GET', ''], ['GET', '/series'], ['GET', '/translator'], ['POST', '/1/retry']]) {
      expect(await call(method, path)).toEqual({ status: 503, body: { error: 'Lingarr não configurado (LINGARR_URL ausente)' } })
    }
  })

  it('answers the queue with the series and the translated lines', async () => {
    const translations = [request({ id: 2, status: 'translating', completedAt: null }), request({ id: 1, episodeId: 71 })]
    await boot({ lingarr: new FakeLingarrGateway({ translations, episodeSeries: { 70: 5 }, translatedLines: { 2: 30 } }) })
    expect(await call('GET', '')).toEqual({
      status: 200,
      body: {
        queued: [], failed: [], completedTotal: 1, completedLastWeek: 0,
        translating: [{ id: 2, title: 'Primal - S01E07 - Plague', seriesId: 5, startedAt: '2020-12-29T10:02:00Z', translatedLines: 30 }],
        completed: [{ id: 1, title: 'Primal - S01E07 - Plague', seriesId: null, completedAt: '2020-12-29T10:02:00Z' }],
      },
    })
  })

  it('answers the badge of the series in the translated mode only', async () => {
    const translations = [request({ id: 1, episodeId: 70 }), request({ id: 2, episodeId: 80, status: 'queued' }), request({ id: 3, episodeId: 90 }), request({ id: 4, episodeId: 95 })]
    const qualityProfiles = [{ id: 22, name: 'Any · EN + tradução' }, { id: 35, name: 'HD · EN + tradução' }, { id: 23, name: 'Any · Dublado' }, { id: 99, name: 'Ultra-HD' }]
    const seriesProfiles = { 1: { title: 'A', profileId: 22 }, 2: { title: 'B', profileId: 35 }, 3: { title: 'C', profileId: 23 }, 4: { title: 'D', profileId: 99 } }
    await boot({ lingarr: new FakeLingarrGateway({ translations, episodeSeries: { 70: 1, 80: 2, 90: 3, 95: 4 } }), sonarr: new FakeSonarrGateway({ qualityProfiles, seriesProfiles }) })
    expect(await call('GET', '/series')).toEqual({ status: 200, body: [{ seriesId: 1, state: 'translated' }, { seriesId: 2, state: 'translating' }] })
  })

  it('has no badge without sonarr, and 502 when sonarr fails', async () => {
    await boot({ lingarr: new FakeLingarrGateway() })
    expect(await call('GET', '/series')).toEqual({ status: 200, body: [] })
    await boot({ lingarr: new FakeLingarrGateway(), sonarr: new FakeSonarrGateway({ failWith: 'Sonarr fora' }) })
    expect(await call('GET', '/series')).toEqual({ status: 502, body: { error: 'Sonarr fora' } })
  })

  it('answers the translator status, or that it is not configured', async () => {
    const status: TranslatorStatus = { state: 'online', model: 'legendas-ptbr', hasModel: true, reason: null }
    await boot({ lingarr: new FakeLingarrGateway(), translator: { readStatus: async () => status } })
    expect(await call('GET', '/translator')).toEqual({ status: 200, body: status })
    await boot({ lingarr: new FakeLingarrGateway() })
    expect(await call('GET', '/translator')).toEqual({ status: 200, body: { state: 'not_configured', model: 'legendas-ptbr', hasModel: false, reason: null } })
  })

  it('a running translation without a line count keeps the queue readable', async () => {
    await boot({ lingarr: new FakeLingarrGateway({ translations: [request({ id: 2, status: 'translating' })], linesError: new TranslationNotFoundError(2) }) })
    const { status, body } = await call('GET', '')
    expect(status).toBe(200)
    expect(body).toMatchObject({ translating: [{ id: 2, translatedLines: null }] })
  })

  it('retries and cancels by id', async () => {
    const lingarr = new FakeLingarrGateway()
    await boot({ lingarr })
    expect(await call('POST', '/3/retry')).toEqual({ status: 202, body: null })
    expect(await call('POST', '/4/cancel')).toEqual({ status: 202, body: null })
    expect(lingarr.actions).toEqual(['retry:3', 'cancel:4'])
  })

  it('maps action errors', async () => {
    await boot({ lingarr: new FakeLingarrGateway() })
    expect(await call('POST', '/abc/cancel')).toEqual({ status: 400, body: { error: 'id de tradução inválido: "abc", esperado inteiro positivo' } })
    await boot({ lingarr: new FakeLingarrGateway({ actionError: new TranslationNotFoundError(3) }) })
    expect((await call('POST', '/3/retry')).status).toBe(404)
    await boot({ lingarr: new FakeLingarrGateway({ actionError: new TranslationStateError('Primal', 'cancelada') }) })
    expect(await call('POST', '/3/cancel')).toEqual({ status: 409, body: { error: 'Primal não pode mais ser cancelada: o estado da tradução mudou' } })
  })

  it('answers what was done about the files without english, without the internal fields', async () => {
    const entry: HandledImport = {
      fileId: 900, seriesId: 217, episodeIds: [30], title: 'Chuhai Lips - S01E03', release: '[ToonsHub] OV', action: 'kept',
      reason: 'Nenhum outro lançamento aprovado', checkedAt: '2026-12-31T12:00:00Z', attempts: 1, isFinal: true, grabId: null,
    }
    await boot({ lingarr: new FakeLingarrGateway(), handledImports: new InMemoryHandledImports([entry]) })
    expect(await call('GET', '/nothing-to-translate')).toEqual({
      status: 200,
      body: [{ id: 900, seriesId: 217, title: 'Chuhai Lips - S01E03', release: '[ToonsHub] OV', action: 'kept', reason: 'Nenhum outro lançamento aprovado', checkedAt: '2026-12-31T12:00:00Z' }],
    })
  })

  it('an unreadable record answers 500 and is logged', async () => {
    const handledImports = new InMemoryHandledImports()
    handledImports.readError = new Error('registro ilegível')
    await boot({ lingarr: new FakeLingarrGateway(), handledImports })
    expect(await call('GET', '/nothing-to-translate')).toEqual({ status: 500, body: { error: 'registro ilegível' } })
    expect(app!.logLines.join('\n')).toContain('nothing to translate read failed')
  })

  it('a lingarr failure answers 502 and is logged', async () => {
    await boot({ lingarr: new FakeLingarrGateway({ failWith: LINGARR_DOWN }) })
    expect(await call('GET', '')).toEqual({ status: 502, body: { error: LINGARR_DOWN } })
    expect(app!.logLines.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({ msg: 'lingarr request failed', path: '/api/translations', reason: LINGARR_DOWN }))
  })
})
