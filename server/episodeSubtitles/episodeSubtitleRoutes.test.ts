// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import type { SeriesFiles } from '../extractedSubtitles/seriesFilesGateway.js'
import type { TranslationRequest } from '../lingarr/translationRequests.js'
import { callApp } from '../test/callApp.js'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import { FakeSeriesFilesGateway } from '../test/FakeSeriesFilesGateway.js'
import { FakeSeriesFolder } from '../test/FakeSeriesFolder.js'
import { FakeSonarrGateway } from '../test/FakeSonarrGateway.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'

const PATH = '/api/episode-subtitles/series/217'
const ROOT = '/tv/Monster Eater'
const fileOf = (episodeNumber: number, subtitles: string[]) =>
  ({ id: 900 + episodeNumber, path: `${ROOT}/S01E0${episodeNumber}.mkv`, size: 5, subtitles, episode: `S01E0${episodeNumber}`, episodeIds: [30 + episodeNumber] })
const monster: SeriesFiles = { id: 217, title: 'Monster Eater', path: ROOT, files: [fileOf(1, ['eng', 'por']), fileOf(2, ['eng', 'chi']), fileOf(3, []), fileOf(4, ['eng'])] }
const DISK = [`${ROOT}/S01E03.en.sdh.srt`, `${ROOT}/S01E03.en.srt`]
const queued: TranslationRequest = { id: 1, episodeId: 74, title: 'x', targetLanguage: 'pt', status: 'queued', createdAt: '', updatedAt: '', completedAt: null, errorMessage: null }
const EPISODES = { 31: 71, 32: 72, 33: 73, 34: 74 }

let app: TestApp
afterEach(() => app.close())

async function setUp({ lingarr = new FakeLingarrGateway({ translations: [queued], seriesEpisodes: { 217: EPISODES } }) as FakeLingarrGateway | null, folder = new FakeSeriesFolder(DISK) as FakeSeriesFolder | null, profileId = 22 } = {}) {
  const sonarr = new FakeSonarrGateway({
    qualityProfiles: [{ id: 22, name: 'Any · EN + tradução' }, { id: 21, name: 'Any · Legenda pt-BR' }],
    seriesProfiles: { 217: { title: 'Monster Eater', profileId } },
  })
  app = await startTestApp({ sonarr, lingarr, seriesFiles: new FakeSeriesFilesGateway([monster]), seriesFolder: folder })
  return { lingarr, folder }
}

const read = async () => JSON.parse((await callApp(app, 'GET', PATH)).body)
const translate = (episodeId: number | string) => callApp(app, 'POST', `${PATH}/episodes/${episodeId}/translate`)

describe('GET /api/episode-subtitles/series/:id', () => {
  it('answers each episode and the summary, reading only the folder of the series', async () => {
    const { folder } = await setUp()
    expect(await read()).toEqual({
      episodes: [
        { episodeId: 31, pt: 'embedded', en: 'embedded', others: [], canTranslate: false },
        { episodeId: 32, pt: 'none', en: 'embedded', others: ['zh'], canTranslate: true },
        { episodeId: 33, pt: 'none', en: 'external', others: [], canTranslate: true },
        { episodeId: 34, pt: 'queued', en: 'embedded', others: [], canTranslate: false },
      ],
      summary: { withPortuguese: 1, total: 4, nothingToTranslate: 0 },
      warnings: [],
    })
    expect(folder?.reads).toEqual([ROOT])
  })

  it('with lingarr down shows the disk and a warning, without the button', async () => {
    await setUp({ lingarr: new FakeLingarrGateway({ failWith: 'timeout' }) })
    const { episodes, warnings } = await read()
    expect(warnings).toEqual(['Lingarr indisponível'])
    expect(episodes.map(({ pt, en, canTranslate }: Record<string, unknown>) => [pt, en, canTranslate])).toEqual([
      ['embedded', 'embedded', false], ['none', 'embedded', false], ['none', 'external', false], ['none', 'embedded', false],
    ])
    expect(app.logLines.join()).toContain('timeout')
  })

  it('a series lingarr does not have yet has no translations, and is not an outage', async () => {
    await setUp({ lingarr: new FakeLingarrGateway({ translations: [queued] }) })
    const { episodes, warnings } = await read()
    expect([warnings, episodes[3].pt, episodes[3].canTranslate]).toEqual([[], 'none', true])
  })

  it('without lingarr shows no button and no outage', async () => {
    await setUp({ lingarr: null })
    const { episodes, warnings } = await read()
    expect([warnings, episodes[1].canTranslate]).toEqual([[], false])
  })

  it.each([['fails to read', 'ENOENT'], ['is not configured', null]])('says external subtitles are missing when the folder %s', async (_case, failWith) => {
    const folder = failWith ? new FakeSeriesFolder(DISK) : null
    if (folder) folder.failWith = failWith
    await setUp({ folder })
    const { episodes, warnings } = await read()
    expect(warnings).toEqual(['Pasta da série não lida: só as legendas embutidas aparecem'])
    expect([episodes[0].pt, episodes[2].en, episodes[1].canTranslate]).toEqual(['embedded', 'none', false])
  })

  it('answers 400 for a bad id and 503 without sonarr', async () => {
    await setUp()
    expect((await callApp(app, 'GET', '/api/episode-subtitles/series/abc')).status).toBe(400)
    await app.close()
    app = await startTestApp()
    expect((await callApp(app, 'GET', PATH)).status).toBe(503)
  })
})

describe('POST /api/episode-subtitles/series/:id/episodes/:episodeId/translate', () => {
  it('asks lingarr to extract when english is only embedded', async () => {
    const { lingarr } = await setUp()
    expect((await translate(32)).status).toBe(202)
    expect(lingarr?.actions).toEqual(['extract:217:32'])
  })

  it('sends the english file when there is one, the full one before the hearing impaired', async () => {
    const { lingarr } = await setUp()
    expect((await translate(33)).status).toBe(202)
    expect(lingarr?.actions).toEqual([`file:73:${ROOT}/S01E03.en.srt`])
  })

  it('lets lingarr find the series by itself when it has not synced it yet', async () => {
    const { lingarr } = await setUp({ lingarr: new FakeLingarrGateway() })
    expect((await translate(33)).status).toBe(202)
    expect(lingarr?.actions).toEqual(['extract:217:33'])
  })

  it.each([['has portuguese', 31], ['is queued', 34], ['has no file', 99]])('refuses an episode that %s', async (_case, episodeId) => {
    const { lingarr } = await setUp()
    expect((await translate(episodeId)).status).toBe(409)
    expect(lingarr?.actions).toEqual([])
  })

  it('refuses a series in another language mode', async () => {
    const { lingarr } = await setUp({ profileId: 21 })
    expect((await translate(32)).status).toBe(409)
    expect(lingarr?.actions).toEqual([])
  })

  it('answers 502 with the reason when lingarr is down', async () => {
    await setUp({ lingarr: new FakeLingarrGateway({ failWith: 'timeout' }) })
    expect(await translate(32)).toEqual({ status: 502, body: JSON.stringify({ error: 'timeout' }) })
  })

  it('answers 400 for a bad episode id', async () => {
    await setUp()
    expect((await translate('x')).status).toBe(400)
  })
})
