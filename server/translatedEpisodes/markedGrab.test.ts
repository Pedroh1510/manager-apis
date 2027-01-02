// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import { FakeSonarrGateway } from '../test/FakeSonarrGateway.js'
import { InMemoryTranslatedEpisodes } from '../test/InMemoryTranslatedEpisodes.js'
import { callApp } from '../test/callApp.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'
import type { SeriesDetail } from '../sonarr/seriesDetail.js'
import { SonarrReleaseExpiredError } from '../sonarr/sonarrGateway.js'

const episode = (id: number, episodeNumber: number, file: { id: number; size: number } | null) =>
  ({ id, episodeNumber, title: 'T', airDateUtc: null, state: file ? 'downloaded' as const : 'missing' as const, monitored: true, file })
const ryddel: SeriesDetail = {
  id: 7, tvdbId: null, imdbId: null, title: 'Ryddel', alternateTitles: [], year: 2026, status: 'ended', network: '', overview: '', sizeOnDisk: 0, episodeFileCount: 1, episodeCount: 2,
  seasons: [{ seasonNumber: 1, monitored: true, episodeFileCount: 1, episodeCount: 2, episodes: [episode(30, 12, null), episode(31, 11, { id: 900, size: 1 })] }],
}
const BODY = { guid: 'g1', indexerId: 3 }

let app: TestApp
afterEach(() => app.close())

async function setUp({ profileId = 21, writeError, episodes = new InMemoryTranslatedEpisodes() }: { profileId?: number; writeError?: Error; episodes?: InMemoryTranslatedEpisodes | null } = {}) {
  const sonarr = new FakeSonarrGateway({
    details: { 7: ryddel }, seriesProfiles: { 7: { title: 'Ryddel', profileId } }, writeError,
    qualityProfiles: [{ id: 21, name: 'Any · Legenda pt-BR' }, { id: 22, name: 'Any · EN + tradução' }],
  })
  app = await startTestApp({ sonarr, lingarr: new FakeLingarrGateway(), translatedEpisodes: episodes })
  return { sonarr, episodes }
}

const grab = (translate?: unknown) => callApp(app, 'POST', '/api/sonarr/releases', { ...BODY, translate })
const grabs = (sonarr: FakeSonarrGateway) => sonarr.calls.filter((call) => call.startsWith('grabRelease'))

describe('POST /api/sonarr/releases with translate', () => {
  it('grabs the release and puts the episode in the list', async () => {
    const { sonarr, episodes } = await setUp()
    expect((await grab({ seriesId: 7, episodeId: 30 })).status).toBe(204)
    expect(grabs(sonarr)).toEqual(['grabRelease:g1:3'])
    expect(episodes?.entries).toEqual([{ seriesId: 7, episodeId: 30, title: 'Ryddel - S01E12', replacedFileId: null, markedAt: expect.any(String), request: null, withoutEnglish: null }])
  })

  it('remembers the file that was there, so it is not taken for the new one', async () => {
    const { episodes } = await setUp()
    await grab({ seriesId: 7, episodeId: 31 })
    expect(episodes?.entries[0]).toMatchObject({ title: 'Ryddel - S01E11', replacedFileId: 900 })
  })

  it('a grab without translate marks nothing', async () => {
    const { episodes } = await setUp()
    expect((await grab()).status).toBe(204)
    expect(episodes?.entries).toEqual([])
  })

  it('a Série com tradução is not marked, since lingarr translates it by itself', async () => {
    const { sonarr, episodes } = await setUp({ profileId: 22 })
    expect((await grab({ seriesId: 7, episodeId: 30 })).status).toBe(204)
    expect([grabs(sonarr).length, episodes?.entries]).toEqual([1, []])
  })

  it('a refused grab marks nothing', async () => {
    const { episodes } = await setUp({ writeError: new SonarrReleaseExpiredError() })
    expect((await grab({ seriesId: 7, episodeId: 30 })).status).toBe(404)
    expect(episodes?.entries).toEqual([])
  })

  it('downloads nothing when the list cannot be read or no round would translate it', async () => {
    const unreadable = new InMemoryTranslatedEpisodes()
    unreadable.readError = new Error('lista ilegível')
    const first = await setUp({ episodes: unreadable })
    expect(await grab({ seriesId: 7, episodeId: 30 })).toEqual({ status: 500, body: JSON.stringify({ error: 'Nada foi baixado: lista ilegível' }) })
    expect(grabs(first.sonarr)).toEqual([])
    await app.close()
    const second = await setUp({ episodes: null })
    expect((await grab({ seriesId: 7, episodeId: 30 })).status).toBe(503)
    expect(grabs(second.sonarr)).toEqual([])
  })

  it('says so when the download started but the episode was not marked', async () => {
    const full = new InMemoryTranslatedEpisodes()
    full.writeError = new Error('disco cheio')
    await setUp({ episodes: full })
    expect(await grab({ seriesId: 7, episodeId: 30 })).toEqual({ status: 500, body: JSON.stringify({ error: 'O download começou, mas o episódio não entrou na lista de tradução: disco cheio' }) })
  })

  it('answers 404 for an episode of another series and 400 for a bad body', async () => {
    const { sonarr } = await setUp()
    expect((await grab({ seriesId: 7, episodeId: 99 })).status).toBe(404)
    for (const translate of [true, {}, { seriesId: 7 }, { seriesId: 0, episodeId: 30 }]) expect((await grab(translate)).status).toBe(400)
    expect(grabs(sonarr)).toEqual([])
  })
})
