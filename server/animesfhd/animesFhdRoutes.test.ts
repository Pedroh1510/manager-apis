// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAnimesFhd } from './animesFhd.js'
import { createJsonLogger } from '../logger.js'
import { DUBBED_PROFILE, dukeNumbering, DUKE_IMDB, DUKE_LINK } from '../test/animesFhdFixtures.js'
import { callApp } from '../test/callApp.js'
import { DUKE_ENTRY, DUKE_SUBTITLED_ENTRY, FakeAnimesFhd, LOCAL_POLICY, refuseDirectAccess, type FakeAnimesFhdOptions } from '../test/FakeAnimesFhd.js'
import { FakeFenixFlix, FENIX_TOKEN, type FakeFenixFlixOptions } from '../test/FakeFenixFlix.js'
import { FakeSonarrGateway, type FakeSonarrData } from '../test/FakeSonarrGateway.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'

const TOKEN = 't0ken-abc'
const opened: { close(): Promise<void> }[] = []
afterEach(async () => void (await Promise.all(opened.splice(0).map((resource) => resource.close()))))

async function appWith(site: FakeAnimesFhdOptions = {}, sonarrData: FakeSonarrData = { numberings: { 7: dukeNumbering([101], [102]) } }, fenixOptions: FakeFenixFlixOptions = {}) {
  const [fake, fenix] = await Promise.all([FakeAnimesFhd.start(site), FakeFenixFlix.start(fenixOptions)])
  const [dataDir, downloadDir] = [mkdtempSync(join(tmpdir(), 'afhd-data-')), mkdtempSync(join(tmpdir(), 'afhd-dir-'))]
  const sonarr = new FakeSonarrGateway(Object.assign(sonarrData, { ...DUBBED_PROFILE, ...sonarrData }))
  const queueLog: string[] = []
  const animesFhd = await createAnimesFhd({ gapMs: 0, config: { downloadDir, accessToken: TOKEN }, dataDir, sonarr, logger: createJsonLogger((line) => queueLog.push(line)), addonUrl: fake.addonUrl, fenixFlixUrl: fenix.url, policy: LOCAL_POLICY })
  const app = await startTestApp({ sonarr, animesFhd })
  opened.push(fake, fenix, app)
  return { app, fake, fenix, downloadDir, queueLog, sonarr, limits: animesFhd.limits.animesfhd, fenixLimits: animesFhd.limits.fenixflix }
}
const call = async (app: TestApp, method: string, path: string, body?: unknown) => {
  const answer = await callApp(app, method, `/api/animesfhd${path}`, body)
  return { status: answer.status, body: answer.body ? JSON.parse(answer.body) : null }
}
const link = (app: TestApp) => call(app, 'PUT', '/series/7/link', { entryId: DUKE_ENTRY })

describe('/api/animesfhd link', () => {
  it('searches, previews, saves and removes', async () => {
    const { app } = await appWith()
    expect((await call(app, 'GET', '/search?q=duke')).body[0]).toMatchObject({ id: DUKE_ENTRY, isDubbed: true })
    expect(await call(app, 'GET', '/series/7/link')).toEqual({ status: 200, body: { link: null } })
    const preview = await call(app, 'GET', `/series/7/preview?entryId=${DUKE_ENTRY}`)
    expect(preview.body).toMatchObject({ entryId: DUKE_ENTRY, name: DUKE_LINK.name, isDubbed: true })
    expect(preview.body.matches).toHaveLength(36)
    expect(preview.body.matches[12]).toEqual({ number: 13, siteTitle: 'Episódio 13', episode: { id: 113, seasonNumber: 2, episodeNumber: 1, title: 'Title 13' } })
    expect(await link(app)).toEqual({ status: 200, body: { link: { entryId: DUKE_ENTRY, name: DUKE_LINK.name } } })
    expect((await call(app, 'GET', '/series/7/link')).body.link.name).toBe(DUKE_LINK.name)
    expect((await call(app, 'DELETE', '/series/7/link')).status).toBe(204)
    expect((await call(app, 'GET', '/series/7/link')).body).toEqual({ link: null })
  })

  it('refuses bad input before asking the site', async () => {
    const { app, fake } = await appWith()
    const answers = await Promise.all([
      call(app, 'GET', '/search?q=%20'), call(app, 'GET', `/search?q=${'x'.repeat(101)}`), call(app, 'GET', '/search'),
      call(app, 'GET', '/series/7/preview?entryId=../../x'), call(app, 'PUT', '/series/7/link', { entryId: 'afhd:1/x' }), call(app, 'PUT', '/series/x/link', { entryId: DUKE_ENTRY }),
      call(app, 'POST', '/series/7/downloads', {}), call(app, 'POST', '/series/7/downloads', { episodeId: '1' }), call(app, 'POST', '/series/7/downloads', { allMissing: false }),
    ])
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 400))
    expect(fake.requests).toEqual([])
  })

  it('answers 404 for an unknown entry or series, and 502 when the site fails', async () => {
    const { app } = await appWith()
    expect((await call(app, 'GET', `/series/7/preview?entryId=${DUKE_SUBTITLED_ENTRY}`)).status).toBe(404)
    expect((await call(app, 'GET', `/series/8/preview?entryId=${DUKE_ENTRY}`)).status).toBe(404)
    const down = await appWith({ answerAddon: (_req, res) => void res.writeHead(500).end() })
    expect(await call(down.app, 'GET', '/search?q=duke')).toEqual({ status: 502, body: { error: 'AnimesFHD respondeu HTTP 500' } })
  })
})

describe('/api/animesfhd downloads', () => {
  it('"all missing" asks the site once, shows the refusal and leaves nothing behind', async () => {
    const { app, fake, downloadDir, queueLog } = await appWith({ answerVideo: refuseDirectAccess })
    await link(app)
    // 36 episodes, one with a file and one that is not monitored.
    expect(await call(app, 'POST', '/series/7/downloads', { allMissing: true })).toEqual({ status: 202, body: { queued: 34 } })
    const reason = 'AnimesFHD recusou o download (HTTP 403, DIRECT_ACCESS)'
    await vi.waitFor(async () => expect((await call(app, 'GET', '/series/7/downloads')).body).toEqual({
      episodes: [{ episodeId: 103, state: 'refused', progress: null, message: reason, source: 'animesfhd' }], stopped: { reason, remaining: 33 },
      blocked: { fenixflix: null, animesfhd: { reason: 'refused', until: expect.any(String), blocksSearch: false } },
    }))
    expect(fake.videoRequests).toBe(1)
    expect(readdirSync(downloadDir)).toEqual([])
    expect(queueLog.map((line) => JSON.parse(line))).toEqual([expect.objectContaining({ msg: 'dubbed download refused', seriesId: 7, episodeId: 103, source: 'animesfhd', step: 'video', host: '127.0.0.1', status: 403, cloudflare: false })])

    for (const body of [{ episodeId: 103 }, { allMissing: true }]) {
      expect(await call(app, 'POST', '/series/7/downloads', body)).toEqual({ status: 409, body: { error: expect.stringMatching(/^AnimesFHD recusou; tente depois de \d\d:\d\d/) } })
    }
    expect(fake.videoRequests).toBe(1)
    // The CDN refused, not the addon: the search still works.
    expect((await call(app, 'GET', '/search?q=duke')).status).toBe(200)
  })

  it('a bad file fails its episode with the reason, and the queue goes on', async () => {
    const { app, fake, downloadDir } = await appWith({ video: Buffer.from('MZ an executable, not a video') }, { numberings: { 7: dukeNumbering(Array.from({ length: 34 }, (_, index) => 101 + index)) } })
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { allMissing: true })
    const message = 'vídeo menor que o mínimo de 20 MB'
    await vi.waitFor(async () => expect((await call(app, 'GET', '/series/7/downloads')).body).toEqual({
      episodes: [135, 136].map((episodeId) => ({ episodeId, state: 'failed', progress: null, message, source: 'animesfhd' })), stopped: null, blocked: { fenixflix: null, animesfhd: null },
    }))
    expect(fake.videoRequests).toBe(2)
    expect(readdirSync(downloadDir)).toEqual([])
  })

  it('no address of the app gives out a downloaded file', async () => {
    const { app, downloadDir } = await appWith()
    const mark = 'conteudo-baixado'
    mkdirSync(join(downloadDir, 'job-1'))
    writeFileSync(join(downloadDir, 'job-1', 'video.mp4'), mark)
    const file = `${basename(downloadDir)}/job-1/video.mp4`
    const paths = [
      `${downloadDir}/job-1/video.mp4`, '/downloads/animesfhd/job-1/video.mp4', '/job-1/video.mp4', `/..%2f${file}`, `/%2e%2e%2f${file}`, `/assets/..%2f..%2f${file}`,
      `/${encodeURIComponent(`${downloadDir}/job-1/video.mp4`)}`, '/api/animesfhd/job-1/video.mp4', '/api/animesfhd/series/7/downloads/job-1/video.mp4',
    ]
    const bodies = await Promise.all(paths.map(async (path) => (await callApp(app, 'GET', path)).body))
    expect(bodies.filter((body) => body.includes(mark))).toEqual([])
  })

  it('the access token goes to the site and shows up nowhere else', async () => {
    const { app, fake, queueLog } = await appWith({ answerVideo: (_req, res) => void res.writeHead(403).end(TOKEN) })
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { episodeId: 113 })
    await vi.waitFor(async () => expect((await call(app, 'GET', '/series/7/downloads')).body.episodes[0].state).toBe('refused'))
    const bodies = await Promise.all(['/api/config', '/api/animesfhd/series/7/downloads', '/api/animesfhd/series/7/link'].map(async (path) => (await callApp(app, 'GET', path)).body))
    expect(fake.requests.some(({ headers }) => headers.authorization?.includes(TOKEN))).toBe(true)
    expect([...bodies, ...app.logLines, ...queueLog].join()).not.toContain(TOKEN)
  })

  it('a refusal in a search pauses the search and the downloads of every series', async () => {
    const { app, fake } = await appWith({ answerAddon: (_req, res) => void res.writeHead(503).end('<title>Attention Required! | Cloudflare</title>') })
    expect((await call(app, 'GET', '/search?q=duke')).status).toBe(502)
    expect(app.logLines.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({ msg: 'dubbed source request failed', source: 'animesfhd', step: 'catalogo', host: '127.0.0.1', status: 503, cloudflare: true }))
    const answers = await Promise.all([call(app, 'GET', '/search?q=other'), call(app, 'GET', `/series/7/preview?entryId=${DUKE_ENTRY}`), link(app), call(app, 'POST', '/series/7/downloads', { episodeId: 103 })])
    expect(answers.map(({ status }) => status)).toEqual([409, 409, 409, 409])
    expect((await call(app, 'GET', '/series/8/downloads')).body).toMatchObject({ episodes: [], blocked: { fenixflix: null, animesfhd: { reason: 'refused', blocksSearch: true } } })
    expect(fake.requests).toHaveLength(1)
  })

  it('the daily limit stops the queue with its own notice', async () => {
    const { app, fake, limits } = await appWith()
    await link(app)
    for (let count = 1; count < 50; count += 1) await limits.countDownload()
    await call(app, 'POST', '/series/7/downloads', { allMissing: true })
    const reason = 'Teto diário do AnimesFHD atingido'
    await vi.waitFor(async () => expect((await call(app, 'GET', '/series/7/downloads')).body).toMatchObject({ episodes: [{ episodeId: 103, state: 'failed' }], stopped: { reason, remaining: 33 }, blocked: { animesfhd: { reason: 'dailyLimit' } } }))
    expect(fake.videoRequests).toBe(1)
    expect(await call(app, 'POST', '/series/7/downloads', { episodeId: 104 })).toEqual({ status: 409, body: { error: reason } })
  })

  it('refreshes the search and the entry only when asked', async () => {
    const { app, fake } = await appWith()
    for (const extra of ['', '', '&refresh=true']) {
      await call(app, 'GET', `/search?q=duke${extra}`)
      await call(app, 'GET', `/series/7/preview?entryId=${DUKE_ENTRY}${extra}`)
    }
    expect(fake.requests).toHaveLength(4)
  })

  it('stops on request', async () => {
    const { app } = await appWith({ answerVideo: (_req, res) => void res.writeHead(200, { 'Content-Type': 'video/mp4' }).write('x') })
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { allMissing: true })
    expect((await call(app, 'DELETE', '/series/7/downloads')).status).toBe(204)
    await vi.waitFor(async () => expect((await call(app, 'GET', '/series/7/downloads')).body).toEqual({ episodes: [], stopped: null, blocked: { fenixflix: null, animesfhd: null } }))
  })

  it('409 without a link or without a missing episode the site has', async () => {
    const { app } = await appWith({}, { numberings: { 7: { ...dukeNumbering(), episodes: dukeNumbering().episodes.map((episode) => ({ ...episode, state: 'downloaded' })) } } })
    expect((await call(app, 'POST', '/series/7/downloads', { allMissing: true })).status).toBe(409)
    await link(app)
    expect(await call(app, 'POST', '/series/7/downloads', { allMissing: true })).toEqual({ status: 409, body: { error: `nenhum episódio faltando e monitorado está no AnimesFHD (36 episódios em ${DUKE_LINK.name})` } })
  })
})

describe('/api/animesfhd downloads from FenixFlix', () => {
  const withImdb = (idsWithFile: number[] = [], unmonitored: number[] = []): FakeSonarrData => ({ numberings: { 7: dukeNumbering(idsWithFile, unmonitored, DUKE_IMDB) } })
  /** Every episode has a file but the last three. */
  const lastThree = () => withImdb(Array.from({ length: 33 }, (_, index) => 101 + index))
  const downloads = async (app: TestApp) => (await call(app, 'GET', '/series/7/downloads')).body

  it('queues every missing monitored episode without a link and without asking any site first', async () => {
    const { app, fake, fenix } = await appWith({}, withImdb([101], [102]), { answerAddon: () => {} })
    expect(await call(app, 'POST', '/series/7/downloads', { allMissing: true })).toEqual({ status: 202, body: { queued: 34 } })
    await vi.waitFor(() => expect(fenix.requests).toHaveLength(1))
    expect(fake.requests).toEqual([])
    await call(app, 'DELETE', '/series/7/downloads')
  })

  it('a refusal pauses FenixFlix alone, stops its queue and never asks AnimesFHD', async () => {
    const { app, fake, fenix, limits } = await appWith({}, lastThree(), { answerAddon: (_req, res) => void res.writeHead(503).end() })
    await link(app)
    const before = fake.requests.length
    await call(app, 'POST', '/series/7/downloads', { allMissing: true })
    const reason = 'FenixFlix recusou o download (HTTP 503)'
    await vi.waitFor(async () => expect(await downloads(app)).toEqual({
      episodes: [{ episodeId: 134, state: 'refused', progress: null, message: reason, source: 'fenixflix' }], stopped: { reason, remaining: 2 },
      blocked: { fenixflix: { reason: 'refused', until: expect.any(String), blocksSearch: true }, animesfhd: null },
    }))
    expect([fenix.requests.length, fake.requests.length - before, limits.readBlock()]).toEqual([1, 0, null])
    expect(await call(app, 'POST', '/series/7/downloads', { episodeId: 134 })).toEqual({ status: 409, body: { error: expect.stringMatching(/^FenixFlix recusou; tente depois de/) } })
  })

  it('a refusal of the reserve does not stop the queue, and the next ones say the reserve is paused', async () => {
    const { app, fake, fenix, fenixLimits } = await appWith({ answerVideo: refuseDirectAccess }, lastThree(), { dubbed: [] })
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { allMissing: true })
    await vi.waitFor(async () => expect(await downloads(app)).toMatchObject({
      episodes: [
        { episodeId: 134, state: 'refused', source: 'animesfhd' },
        ...[135, 136].map((episodeId) => ({ episodeId, state: 'unavailable', source: 'fenixflix', message: expect.stringContaining('AnimesFHD recusou; tente depois de') })),
      ],
      stopped: null,
    }))
    expect([fenix.requests.length, fake.videoRequests, fenixLimits.readBlock()]).toEqual([3, 1, null])
  })

  it('removing the link keeps what comes from FenixFlix', async () => {
    const { app, fenix } = await appWith({}, withImdb(), { answerAddon: () => {} })
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { episodeId: 113 })
    await vi.waitFor(() => expect(fenix.requests).toHaveLength(1))
    await call(app, 'DELETE', '/series/7/link')
    expect((await downloads(app)).episodes).toMatchObject([{ episodeId: 113, state: 'downloading' }])
    await call(app, 'DELETE', '/series/7/downloads')
  })

  it('the signed link reaches no log and no answer', async () => {
    const answers: FakeFenixFlixOptions[] = [{ answerVideo: (_req, res) => void res.writeHead(403).end(FENIX_TOKEN) }, { answerVideo: (_req, res) => void res.destroy() }, {}]
    for (const options of answers) {
      const { app, fenix, queueLog } = await appWith({}, withImdb(), options)
      await call(app, 'POST', '/series/7/downloads', { episodeId: 113 })
      await vi.waitFor(async () => expect((await downloads(app)).episodes[0].state).toMatch(/refused|failed/))
      const bodies = await Promise.all(['/series/7/downloads', '/downloads'].map(async (path) => JSON.stringify(await call(app, 'GET', path))))
      expect(fenix.requests.some(({ path }) => path.includes(FENIX_TOKEN))).toBe(true)
      expect([...bodies, ...app.logLines, ...queueLog].join()).not.toContain(FENIX_TOKEN)
    }
  })

  it('409 outside the dubbed mode, whatever is asked', async () => {
    for (const profileId of [35, 99]) {
      const { app, fenix } = await appWith({}, { ...withImdb(), seriesProfiles: { 7: { title: 'Duke', profileId } } })
      for (const body of [{ episodeId: 113 }, { allMissing: true }]) {
        expect(await call(app, 'POST', '/series/7/downloads', body)).toEqual({ status: 409, body: { error: expect.stringContaining('a série não está no Modo de idioma Dublado') } })
      }
      expect(fenix.requests).toEqual([])
    }
  })

  it('409 for an episode that has a file, is not monitored or is not of the series', async () => {
    const { app } = await appWith({}, withImdb([101], [102]))
    for (const [episodeId, error] of [[101, 'já tem arquivo'], [102, 'não está monitorado'], [999, 'não tem o episódio']]) {
      expect(await call(app, 'POST', '/series/7/downloads', { episodeId })).toEqual({ status: 409, body: { error: expect.stringContaining(error as string) } })
    }
    const complete = await appWith({}, { numberings: { 7: { ...dukeNumbering([], [], DUKE_IMDB), episodes: [] } } })
    expect((await call(complete.app, 'POST', '/series/7/downloads', { allMissing: true })).body.error).toMatch(/^nenhum episódio faltando e monitorado em .*Duke/)
  })

  it('leaves the specials out, one by one and in "all missing"', async () => {
    const { episodes, ...series } = dukeNumbering([], [], DUKE_IMDB)
    const special = { ...episodes[0], id: 900, seasonNumber: 0, absoluteNumber: null }
    const { app, fenix } = await appWith({}, { numberings: { 7: { ...series, episodes: [special] } } })
    expect(await call(app, 'POST', '/series/7/downloads', { episodeId: 900 })).toEqual({ status: 409, body: { error: expect.stringContaining('especiais (temporada 0) não são baixados') } })
    expect((await call(app, 'POST', '/series/7/downloads', { allMissing: true })).status).toBe(409)
    expect(fenix.requests).toEqual([])
  })

  it('without an IMDb id it says so, unless the series is linked', async () => {
    const { app } = await appWith()
    for (const body of [{ episodeId: 113 }, { allMissing: true }]) expect(await call(app, 'POST', '/series/7/downloads', body)).toEqual({ status: 409, body: { error: expect.stringContaining('não tem id do IMDb') } })
  })
})

describe('GET /api/animesfhd/downloads', () => {
  const hangingVideo: FakeAnimesFhdOptions = { answerVideo: (_req, res) => void res.writeHead(200, { 'Content-Type': 'video/mp4' }).write('x') }
  const idle = (source: string) => ({ source, state: 'normal', until: null, reason: null, daily: { used: 0, limit: 50 } })
  const label = (seasonNumber: number, episodeNumber: number, title: string) => ({ seasonNumber, episodeNumber, title })

  it('an idle server is normal and empty, without asking anyone', async () => {
    const { app, fake, sonarr } = await appWith()
    expect(await call(app, 'GET', '/downloads')).toEqual({ status: 200, body: { sources: [idle('fenixflix'), idle('animesfhd')], items: [], stoppedSeries: [] } })
    expect([fake.requests, sonarr.calls]).toEqual([[], []])
  })

  it('names the episodes of the queue, reading Sonarr once and the site never', async () => {
    const { app, fake, sonarr } = await appWith(hangingVideo)
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { episodeId: 113 })
    await call(app, 'POST', '/series/7/downloads', { episodeId: 114 })
    await vi.waitFor(async () => expect((await call(app, 'GET', '/downloads')).body.sources[1].daily.used).toBe(1))
    const [siteRequests, sonarrCalls] = [fake.requests.length, sonarr.calls.length]
    const title = 'The Duke of Death and His Maid'
    expect((await call(app, 'GET', '/downloads')).body.items).toEqual([
      { seriesId: 7, seriesTitle: title, episodeId: 113, episode: label(2, 1, 'Title 13'), state: 'downloading', progress: expect.any(Number), message: null, source: 'animesfhd' },
      { seriesId: 7, seriesTitle: title, episodeId: 114, episode: label(2, 2, 'Title 14'), state: 'queued', progress: null, message: null, source: 'animesfhd' },
    ])
    expect([fake.requests.length, sonarr.calls.length]).toEqual([siteRequests, sonarrCalls])
    await call(app, 'DELETE', '/series/7/downloads')
  })

  it('shows the pause with its reason and the series that stopped', async () => {
    const { app } = await appWith({ answerVideo: refuseDirectAccess })
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { allMissing: true })
    const reason = 'AnimesFHD recusou o download (HTTP 403, DIRECT_ACCESS)'
    await vi.waitFor(async () => expect((await call(app, 'GET', '/downloads')).body).toEqual({
      sources: [idle('fenixflix'), { source: 'animesfhd', state: 'paused', until: expect.stringMatching(/^\d{4}-.*Z$/), reason: 'o site recusou um vídeo', daily: { used: 1, limit: 50 } }],
      items: [{ seriesId: 7, seriesTitle: 'The Duke of Death and His Maid', episodeId: 103, episode: label(1, 3, 'Title 3'), state: 'refused', progress: null, message: reason, source: 'animesfhd' }],
      stoppedSeries: [{ seriesId: 7, seriesTitle: 'The Duke of Death and His Maid', reason, remaining: 33 }],
    }))
  })

  it('tells a refusal of the addon and the daily limit apart', async () => {
    const { app, limits } = await appWith()
    for (let count = 0; count < 50; count += 1) await limits.countDownload()
    expect((await call(app, 'GET', '/downloads')).body).toMatchObject({ sources: [{ state: 'normal' }, { state: 'dailyLimit', until: expect.any(String), reason: 'teto de 50 vídeos por dia', daily: { used: 50, limit: 50 } }] })
    await limits.refused('catalogo', null)
    expect((await call(app, 'GET', '/downloads')).body.sources[1]).toMatchObject({ state: 'paused', reason: 'o site recusou uma consulta' })
  })

  it('still shows the queue, without names, when Sonarr does not answer', async () => {
    const data: FakeSonarrData = { numberings: { 7: dukeNumbering() } }
    const { app } = await appWith(hangingVideo, data)
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { episodeId: 113 })
    data.failWith = 'Sonarr fora do ar'
    expect(await call(app, 'GET', '/downloads')).toMatchObject({ status: 200, body: { items: [{ seriesId: 7, seriesTitle: null, episodeId: 113, episode: null }] } })
  })
})

describe('/api/animesfhd off', () => {
  it('answers 503 and the config says so', async () => {
    const app = await startTestApp()
    opened.push(app)
    expect(await call(app, 'GET', '/search?q=x')).toEqual({ status: 503, body: { error: 'Fonte dublada desligada (ANIMESFHD_DOWNLOAD_DIR ausente)' } })
    expect((await call(app, 'GET', '/downloads')).status).toBe(503)
    expect(JSON.parse((await callApp(app, 'GET', '/api/config')).body).animesfhd).toBe(false)
  })
})
