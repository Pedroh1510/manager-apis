// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { LingarrGateway } from '../lingarr/lingarrGateway.js'
import { callApp } from '../test/callApp.js'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import { FakeSonarrGateway } from '../test/FakeSonarrGateway.js'
import { InMemoryPendingMarks } from '../test/InMemoryPendingMarks.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'

const SERIES_ID = 7
const LINGARR_DOWN = 'Lingarr indisponível em http://lingarr:9876: timeout'
const LINGARR_OFF = 'Lingarr não configurado (LINGARR_URL ausente): a legenda em inglês não será traduzida'

/** The profiles in production; ids are arbitrary on purpose. */
const PROFILE_IDS = {
  'Any': 1, 'HD - 720p/1080p': 6,
  'Any · Legenda pt-BR': 21, 'Any · EN + tradução': 22, 'Any · Dublado': 23,
  'HD · Legenda pt-BR': 34, 'HD · EN + tradução': 35, 'HD · Dublado': 36,
}
type ProfileName = keyof typeof PROFILE_IDS
const allProfiles = Object.entries(PROFILE_IDS).map(([name, id]) => ({ id, name }))

/** A Sonarr that already knows the series it is about to add, as the real one does right after the add. */
const sonarrAdding = (profile: ProfileName, qualityProfiles = allProfiles) => new FakeSonarrGateway({
  qualityProfiles, addOptions: { qualityProfiles, rootFolders: [] }, addedSeriesId: SERIES_ID,
  seriesProfiles: { [SERIES_ID]: { title: 'Frieren', profileId: PROFILE_IDS[profile] } },
})

let app: TestApp | undefined
let pendingMarks: InMemoryPendingMarks

beforeEach(() => {
  pendingMarks = new InMemoryPendingMarks()
})

afterEach(async () => {
  await app?.close()
  app = undefined
})

async function add(sonarr: FakeSonarrGateway, lingarr: LingarrGateway | null, resolution: string, languageMode: string) {
  app = await startTestApp({ sonarr, lingarr, pendingMarks, markRetryDelaysMs: [1, 1] })
  const body = { tvdbId: 424536, resolution, languageMode, rootFolderPath: '/anime', seriesType: 'anime', monitor: 'all', searchForMissingEpisodes: true }
  const res = await callApp(app, 'POST', '/api/sonarr/series', body)
  return { status: res.status, body: JSON.parse(res.body) as unknown }
}

function addedProfileId(sonarr: FakeSonarrGateway): number | undefined {
  const call = sonarr.calls.find((name) => name.startsWith('addSeries:'))
  if (!call) return undefined
  return (JSON.parse(call.slice('addSeries:'.length)) as { qualityProfileId: number }).qualityProfileId
}

describe('POST /api/sonarr/series with a language mode', () => {
  it.each<[string, string, ProfileName]>([
    ['any', 'subtitled', 'Any · Legenda pt-BR'],
    ['any', 'translated', 'Any · EN + tradução'],
    ['any', 'dubbed', 'Any · Dublado'],
    ['hd', 'subtitled', 'HD · Legenda pt-BR'],
    ['hd', 'translated', 'HD · EN + tradução'],
    ['hd', 'dubbed', 'HD · Dublado'],
  ])('%s + %s adds with the profile "%s"', async (resolution, mode, profile) => {
    const sonarr = sonarrAdding(profile)
    const answer = await add(sonarr, new FakeLingarrGateway({ translated: { [SERIES_ID]: false } }), resolution, mode)
    expect(answer).toEqual({ status: 201, body: { id: SERIES_ID, warning: null, willRetry: false } })
    expect(pendingMarks.seriesIds).toEqual([])
    expect(addedProfileId(sonarr)).toBe(PROFILE_IDS[profile])
  })

  it('only the translated mode marks the new series in lingarr', async () => {
    const translated = new FakeLingarrGateway({ translated: { [SERIES_ID]: false } })
    await add(sonarrAdding('HD · EN + tradução'), translated, 'hd', 'translated')
    expect(translated.writes).toEqual([{ series: { sonarrId: SERIES_ID, title: 'Frieren' }, isTranslated: true }])
    await app!.close()

    const dubbed = new FakeLingarrGateway({ translated: { [SERIES_ID]: false } })
    await add(sonarrAdding('HD · Dublado'), dubbed, 'hd', 'dubbed')
    expect(dubbed.writes).toEqual([])
  })

  it.each<[string, LingarrGateway | null, string, boolean]>([
    ['is down', new FakeLingarrGateway({ failWith: LINGARR_DOWN }), LINGARR_DOWN, true],
    ['has not synced the series yet', new FakeLingarrGateway(), 'Frieren ainda não foi sincronizada no Lingarr', true],
    ['is off', null, LINGARR_OFF, false],
  ])('keeps the series and warns when lingarr %s', async (_case, lingarr, warning, willRetry) => {
    const sonarr = sonarrAdding('HD · EN + tradução')
    expect(await add(sonarr, lingarr, 'hd', 'translated')).toEqual({ status: 201, body: { id: SERIES_ID, warning, willRetry } })
    expect(pendingMarks.seriesIds).toEqual(willRetry ? [SERIES_ID] : [])
    expect(sonarr.calls.filter((name) => name.startsWith('deleteSeries'))).toEqual([])
  })

  it('asks lingarr for the new series and marks it within the same request', async () => {
    const lingarr = new FakeLingarrGateway()
    let reads = 0
    // Lingarr only queues the sync: the series shows up a little later.
    lingarr.onIsTranslated = async () => {
      reads += 1
      if (reads === 3) lingarr.addShow(SERIES_ID)
    }
    expect(await add(sonarrAdding('HD · EN + tradução'), lingarr, 'hd', 'translated')).toEqual({ status: 201, body: { id: SERIES_ID, warning: null, willRetry: false } })
    expect(lingarr.syncs).toBe(1)
    expect(lingarr.writes).toEqual([{ series: { sonarrId: SERIES_ID, title: 'Frieren' }, isTranslated: true }])
    expect(pendingMarks.seriesIds).toEqual([])
  })

  it('gives up after a few tries, and does not insist on a lingarr that is down', async () => {
    const notSynced = new FakeLingarrGateway()
    let reads = 0
    notSynced.onIsTranslated = async () => void (reads += 1)
    await add(sonarrAdding('HD · EN + tradução'), notSynced, 'hd', 'translated')
    expect([reads, notSynced.syncs]).toEqual([3, 1])
    await app!.close()

    reads = 0
    const down = new FakeLingarrGateway({ failWith: LINGARR_DOWN })
    down.onIsTranslated = async () => void (reads += 1)
    await add(sonarrAdding('HD · EN + tradução'), down, 'hd', 'translated')
    expect(reads).toBe(1)
  })

  it('stops when the user changes the mode while it waits', async () => {
    const lingarr = new FakeLingarrGateway()
    const sonarr = sonarrAdding('HD · EN + tradução')
    lingarr.onSync = () => {
      lingarr.addShow(SERIES_ID)
      void sonarr.setSeriesProfile(SERIES_ID, PROFILE_IDS['HD · Dublado'])
    }
    expect(await add(sonarr, lingarr, 'hd', 'translated')).toEqual({ status: 201, body: { id: SERIES_ID, warning: null, willRetry: false } })
    expect([lingarr.writes, pendingMarks.seriesIds]).toEqual([[], []])
  })

  it('does not promise a retry where no round runs', async () => {
    app = await startTestApp({ sonarr: sonarrAdding('HD · EN + tradução'), lingarr: new FakeLingarrGateway(), pendingMarks: null })
    const body = { tvdbId: 424536, resolution: 'hd', languageMode: 'translated', rootFolderPath: '/anime', seriesType: 'anime', monitor: 'all', searchForMissingEpisodes: true }
    const res = await callApp(app, 'POST', '/api/sonarr/series', body)
    expect(JSON.parse(res.body)).toEqual({ id: SERIES_ID, warning: 'Frieren ainda não foi sincronizada no Lingarr', willRetry: false })
  })

  it('does not promise a retry it could not record', async () => {
    pendingMarks.error = new Error('EROFS')
    expect(await add(sonarrAdding('HD · EN + tradução'), new FakeLingarrGateway(), 'hd', 'translated')).toMatchObject({ status: 201, body: { willRetry: false } })
    expect(app!.logLines.join('\n')).toContain('EROFS')
  })

  it('logs a lingarr failure', async () => {
    await add(sonarrAdding('HD · EN + tradução'), new FakeLingarrGateway({ failWith: LINGARR_DOWN }), 'hd', 'translated')
    expect(app!.logLines.join('\n')).toContain('new series not marked for translation')
  })

  it('a sonarr failure after the add is a warning too, since the series is already there', async () => {
    const sonarr = new FakeSonarrGateway({ addOptions: { qualityProfiles: allProfiles, rootFolders: [] }, addedSeriesId: SERIES_ID })
    expect(await add(sonarr, new FakeLingarrGateway(), 'hd', 'translated')).toEqual({
      status: 201, body: { id: SERIES_ID, warning: `série ${SERIES_ID} não encontrada no Sonarr`, willRetry: false },
    })
  })

  it('answers 409 without adding when sonarr lacks the profile', async () => {
    const sonarr = sonarrAdding('Any', allProfiles.filter(({ name }) => name !== 'HD · Dublado'))
    expect(await add(sonarr, null, 'hd', 'dubbed')).toEqual({
      status: 409, body: { error: 'O perfil "HD · Dublado" não existe no Sonarr: crie-o para usar este modo' },
    })
    expect(addedProfileId(sonarr)).toBeUndefined()
  })
})
