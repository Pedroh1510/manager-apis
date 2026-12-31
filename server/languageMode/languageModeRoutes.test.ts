// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import type { LingarrGateway } from '../lingarr/lingarrGateway.js'
import { SonarrGatewayError } from '../sonarr/sonarrGateway.js'
import { callApp } from '../test/callApp.js'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import { FakeSonarrGateway, type FakeSonarrData } from '../test/FakeSonarrGateway.js'
import { InMemoryPendingMarks } from '../test/InMemoryPendingMarks.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'

const PATH = '/api/language-mode/series/1'
const LINGARR_DOWN = 'Lingarr indisponível em http://lingarr:9876: timeout'
const LINGARR_OFF = 'Lingarr não configurado (LINGARR_URL ausente): a legenda em inglês não será traduzida'
const NOT_MARKED = 'A série ainda não está marcada para tradução no Lingarr'
const STILL_MARKED = 'A série continua marcada para tradução no Lingarr'

/** The profiles in production; ids are arbitrary on purpose. */
const PROFILE_IDS = {
  'Any': 1, 'SD': 2, 'HD - 720p/1080p': 6,
  'Any · Legenda pt-BR': 21, 'Any · EN + tradução': 22, 'Any · Dublado': 23,
  'HD · Legenda pt-BR': 34, 'HD · EN + tradução': 35, 'HD · Dublado': 36,
}
type ProfileName = keyof typeof PROFILE_IDS
const qualityProfiles = Object.entries(PROFILE_IDS).map(([name, id]) => ({ id, name }))

const sonarrWith = (profile: ProfileName, data: FakeSonarrData = {}) =>
  new FakeSonarrGateway({ qualityProfiles, seriesProfiles: { 1: { title: 'The Wire', profileId: PROFILE_IDS[profile] } }, ...data })

let app: TestApp | undefined

afterEach(async () => {
  await app?.close()
  app = undefined
})

async function boot(sonarr: FakeSonarrGateway | null, lingarr: LingarrGateway | null, pendingMarks?: InMemoryPendingMarks) {
  await app?.close()
  app = await startTestApp({ sonarr, lingarr, pendingMarks })
}

async function call(method: string, path = PATH, body?: unknown) {
  const res = await callApp(app!, method, path, body)
  return { status: res.status, body: JSON.parse(res.body) as unknown }
}

const sonarrWrites = (sonarr: FakeSonarrGateway) => sonarr.calls.filter((name) => !name.startsWith('read'))

describe('GET /api/language-mode/series/:id', () => {
  it.each<[ProfileName, string, boolean]>([
    ['Any · Legenda pt-BR', 'subtitled', false],
    ['HD · Legenda pt-BR', 'subtitled', false],
    ['Any · EN + tradução', 'translated', true],
    ['HD · EN + tradução', 'translated', true],
    ['Any · Dublado', 'dubbed', false],
    ['HD · Dublado', 'dubbed', false],
    ['Any', 'subtitled', false],
    ['HD - 720p/1080p', 'subtitled', false],
  ])('profile "%s" is mode %s', async (profile, mode, isTranslated) => {
    await boot(sonarrWith(profile), new FakeLingarrGateway({ translated: { 1: isTranslated } }))
    expect(await call('GET')).toEqual({ status: 200, body: { mode, warning: null, canRetry: false } })
  })

  it('a profile outside the modes is reported, never guessed', async () => {
    await boot(sonarrWith('SD'), new FakeLingarrGateway({ translated: { 1: false } }))
    const warning = 'O perfil "SD" do Sonarr não tem modo de idioma: troque o perfil da série no Sonarr'
    expect(await call('GET')).toEqual({ status: 200, body: { mode: null, warning, canRetry: false } })
  })

  it('warns when lingarr does not match the mode', async () => {
    await boot(sonarrWith('Any · EN + tradução'), new FakeLingarrGateway({ translated: { 1: false } }))
    expect(await call('GET')).toEqual({ status: 200, body: { mode: 'translated', warning: NOT_MARKED, canRetry: true } })
    await boot(sonarrWith('Any · Dublado'), new FakeLingarrGateway({ translated: { 1: true } }))
    expect(await call('GET')).toEqual({ status: 200, body: { mode: 'dubbed', warning: STILL_MARKED, canRetry: true } })
  })

  it('a series lingarr has not synced only matters to the translated mode', async () => {
    await boot(sonarrWith('Any · EN + tradução'), new FakeLingarrGateway())
    const warning = 'The Wire ainda não foi sincronizada no Lingarr'
    expect(await call('GET')).toEqual({ status: 200, body: { mode: 'translated', warning, canRetry: true } })
    await boot(sonarrWith('Any · Legenda pt-BR'), new FakeLingarrGateway())
    expect(await call('GET')).toEqual({ status: 200, body: { mode: 'subtitled', warning: null, canRetry: false } })
  })

  it('still shows the mode when lingarr is down, and logs it', async () => {
    await boot(sonarrWith('Any · EN + tradução'), new FakeLingarrGateway({ failWith: LINGARR_DOWN }))
    expect(await call('GET')).toEqual({ status: 200, body: { mode: 'translated', warning: LINGARR_DOWN, canRetry: true } })
    expect(app!.logLines.join('\n')).toContain(LINGARR_DOWN)
  })

  it('without lingarr only the translated mode warns', async () => {
    await boot(sonarrWith('HD · EN + tradução'), null)
    expect(await call('GET')).toEqual({ status: 200, body: { mode: 'translated', warning: LINGARR_OFF, canRetry: false } })
    await boot(sonarrWith('HD · Dublado'), null)
    expect(await call('GET')).toEqual({ status: 200, body: { mode: 'dubbed', warning: null, canRetry: false } })
  })

  it('answers 503 without sonarr, 400 for a bad id, 404 for an unknown series and 502 when sonarr fails', async () => {
    await boot(null, new FakeLingarrGateway())
    expect(await call('GET')).toEqual({ status: 503, body: { error: 'Sonarr não configurado (SONARR_URL ausente)' } })
    await boot(sonarrWith('Any'), null)
    expect((await call('GET', '/api/language-mode/series/abc')).status).toBe(400)
    expect(await call('GET', '/api/language-mode/series/99')).toEqual({ status: 404, body: { error: 'série 99 não encontrada no Sonarr' } })
    await boot(sonarrWith('Any', { failWith: 'Sonarr indisponível' }), null)
    expect(await call('GET')).toEqual({ status: 502, body: { error: 'Sonarr indisponível' } })
  })
})

describe('PUT /api/language-mode/series/:id', () => {
  it.each<[ProfileName, string, ProfileName]>([
    ['Any · Legenda pt-BR', 'dubbed', 'Any · Dublado'],
    ['HD · Legenda pt-BR', 'translated', 'HD · EN + tradução'],
    ['HD · Dublado', 'subtitled', 'HD · Legenda pt-BR'],
    ['Any', 'translated', 'Any · EN + tradução'],
    ['HD - 720p/1080p', 'dubbed', 'HD · Dublado'],
  ])('from "%s" to %s moves to "%s" and changes nothing else in sonarr', async (from, mode, to) => {
    const sonarr = sonarrWith(from)
    await boot(sonarr, new FakeLingarrGateway({ translated: { 1: false } }))
    expect(await call('PUT', PATH, { mode })).toEqual({ status: 200, body: { mode, warning: null, canRetry: false } })
    expect(sonarrWrites(sonarr)).toEqual([`setSeriesProfile:1:${PROFILE_IDS[to]}`])
  })

  it('entering the translated mode marks the series in lingarr and leaving it unmarks', async () => {
    const lingarr = new FakeLingarrGateway({ translated: { 1: false } })
    await boot(sonarrWith('Any · Legenda pt-BR'), lingarr)
    await call('PUT', PATH, { mode: 'translated' })
    await call('PUT', PATH, { mode: 'dubbed' })
    const series = { sonarrId: 1, title: 'The Wire' }
    expect(lingarr.writes).toEqual([{ series, isTranslated: true }, { series, isTranslated: false }])
  })

  it('leaving the translated mode works for a series lingarr does not have', async () => {
    await boot(sonarrWith('Any · EN + tradução'), new FakeLingarrGateway())
    expect(await call('PUT', PATH, { mode: 'subtitled' })).toEqual({ status: 200, body: { mode: 'subtitled', warning: null, canRetry: false } })
  })

  it('without lingarr the translated mode is saved with a warning', async () => {
    await boot(sonarrWith('Any · Legenda pt-BR'), null)
    expect(await call('PUT', PATH, { mode: 'translated' })).toEqual({ status: 200, body: { mode: 'translated', warning: LINGARR_OFF, canRetry: false } })
  })

  it('a lingarr failure after sonarr changed says so, and the next read shows the real state', async () => {
    await boot(sonarrWith('Any · Legenda pt-BR'), new FakeLingarrGateway({ failWith: LINGARR_DOWN }))
    const error = `O perfil no Sonarr já mudou para "Any · EN + tradução", mas o Lingarr não foi atualizado: ${LINGARR_DOWN}`
    expect(await call('PUT', PATH, { mode: 'translated' })).toEqual({ status: 502, body: { error } })
    expect(app!.logLines.join('\n')).toContain('language mode half saved')
    expect(await call('GET')).toEqual({ status: 200, body: { mode: 'translated', warning: LINGARR_DOWN, canRetry: true } })
  })

  it('entering the translated mode before lingarr synced the series is a failure too', async () => {
    await boot(sonarrWith('Any · Legenda pt-BR'), new FakeLingarrGateway())
    const answer = await call('PUT', PATH, { mode: 'translated' })
    expect(answer.status).toBe(502)
    expect(answer.body).toEqual({ error: expect.stringContaining('The Wire ainda não foi sincronizada no Lingarr') })
  })

  it('saving the current mode again only retries lingarr', async () => {
    const sonarr = sonarrWith('Any · EN + tradução')
    const lingarr = new FakeLingarrGateway({ translated: { 1: false } })
    await boot(sonarr, lingarr)
    expect(await call('PUT', PATH, { mode: 'translated' })).toEqual({ status: 200, body: { mode: 'translated', warning: null, canRetry: false } })
    expect(sonarrWrites(sonarr)).toEqual([])
    expect(lingarr.writes).toHaveLength(1)
  })

  it.each(['translated', 'dubbed'])('choosing the mode %s by hand ends the automatic retries of that series', async (mode) => {
    const pending = new InMemoryPendingMarks([1, 2])
    await boot(sonarrWith('HD · EN + tradução'), new FakeLingarrGateway({ translated: { 1: false } }), pending)
    expect((await call('PUT', PATH, { mode })).status).toBe(200)
    expect(pending.seriesIds).toEqual([2])
  })

  it('a saved mode is not an error when the record of retries is unreadable', async () => {
    const pending = new InMemoryPendingMarks([1])
    pending.error = new Error('ilegíveis')
    await boot(sonarrWith('HD · EN + tradução'), new FakeLingarrGateway({ translated: { 1: false } }), pending)
    expect((await call('PUT', PATH, { mode: 'dubbed' })).status).toBe(200)
    expect(app!.logLines.join('\n')).toContain('ilegíveis')
  })

  it('a mode that lingarr did not take keeps the retries', async () => {
    const pending = new InMemoryPendingMarks([1])
    await boot(sonarrWith('HD · EN + tradução'), new FakeLingarrGateway({ failWith: LINGARR_DOWN }), pending)
    expect((await call('PUT', PATH, { mode: 'translated' })).status).toBe(502)
    expect(pending.seriesIds).toEqual([1])
  })

  it('a sonarr failure leaves lingarr alone', async () => {
    const lingarr = new FakeLingarrGateway({ translated: { 1: false } })
    await boot(sonarrWith('Any · Legenda pt-BR', { writeError: new SonarrGatewayError('Sonarr indisponível') }), lingarr)
    expect(await call('PUT', PATH, { mode: 'translated' })).toEqual({ status: 502, body: { error: 'Sonarr indisponível' } })
    expect(lingarr.writes).toEqual([])
  })

  it('refuses with nothing changed when the profile is unknown or the target is missing', async () => {
    const lingarr = new FakeLingarrGateway({ translated: { 1: false } })
    const outside = sonarrWith('SD')
    await boot(outside, lingarr)
    expect(await call('PUT', PATH, { mode: 'dubbed' })).toEqual({
      status: 409, body: { error: 'O perfil "SD" do Sonarr não tem modo de idioma: troque o perfil da série no Sonarr' },
    })
    const incomplete = sonarrWith('HD · Legenda pt-BR', { qualityProfiles: qualityProfiles.filter(({ name }) => name !== 'HD · Dublado') })
    await boot(incomplete, lingarr)
    expect(await call('PUT', PATH, { mode: 'dubbed' })).toEqual({
      status: 409, body: { error: 'O perfil "HD · Dublado" não existe no Sonarr: crie-o para usar este modo' },
    })
    expect([...sonarrWrites(outside), ...sonarrWrites(incomplete), ...lingarr.writes]).toEqual([])
  })

  it('rejects an unknown mode', async () => {
    await boot(sonarrWith('Any'), null)
    expect(await call('PUT', PATH, { mode: 'raw' })).toEqual({
      status: 400, body: { error: 'corpo inválido: esperado { mode: subtitled|translated|dubbed }, recebido {"mode":"raw"}' },
    })
  })
})
