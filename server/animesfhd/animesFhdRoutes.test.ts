// @vitest-environment node
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAnimesFhd } from './animesFhd.js'
import { createJsonLogger } from '../logger.js'
import { dukeNumbering, DUKE_LINK } from '../test/animesFhdFixtures.js'
import { callApp } from '../test/callApp.js'
import { DUKE_ENTRY, DUKE_SUBTITLED_ENTRY, FakeAnimesFhd, LOCAL_POLICY, refuseDirectAccess, type FakeAnimesFhdOptions } from '../test/FakeAnimesFhd.js'
import { FakeSonarrGateway, type FakeSonarrData } from '../test/FakeSonarrGateway.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'

const TOKEN = 't0ken-abc'
const opened: { close(): Promise<void> }[] = []
afterEach(async () => void (await Promise.all(opened.splice(0).map((resource) => resource.close()))))

async function appWith(site: FakeAnimesFhdOptions = {}, sonarrData: FakeSonarrData = { numberings: { 7: dukeNumbering([101], [102]) } }) {
  const fake = await FakeAnimesFhd.start(site)
  const [dataDir, downloadDir] = [mkdtempSync(join(tmpdir(), 'afhd-data-')), mkdtempSync(join(tmpdir(), 'afhd-dir-'))]
  const sonarr = new FakeSonarrGateway(sonarrData)
  const queueLog: string[] = []
  const animesFhd = await createAnimesFhd({ gapMs: 0, config: { downloadDir, accessToken: TOKEN }, dataDir, sonarr, logger: createJsonLogger((line) => queueLog.push(line)), addonUrl: fake.addonUrl, policy: LOCAL_POLICY })
  const app = await startTestApp({ sonarr, animesFhd })
  opened.push(fake, app)
  return { app, fake, downloadDir, queueLog, sonarr, limits: animesFhd.limits }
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
      episodes: [{ episodeId: 103, state: 'refused', progress: null, message: reason }], stopped: { reason, remaining: 33 },
      blocked: { reason: 'refused', until: expect.any(String), blocksSearch: false },
    }))
    expect(fake.videoRequests).toBe(1)
    expect(readdirSync(downloadDir)).toEqual([])
    expect(queueLog.map((line) => JSON.parse(line))).toEqual([expect.objectContaining({ msg: 'animesfhd download refused', seriesId: 7, episodeId: 103, step: 'video', host: '127.0.0.1', status: 403, cloudflare: false })])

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
      episodes: [135, 136].map((episodeId) => ({ episodeId, state: 'failed', progress: null, message })), stopped: null, blocked: null,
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
    expect(app.logLines.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({ msg: 'animesfhd request failed', step: 'catalogo', host: '127.0.0.1', status: 503, cloudflare: true }))
    const answers = await Promise.all([call(app, 'GET', '/search?q=other'), call(app, 'GET', `/series/7/preview?entryId=${DUKE_ENTRY}`), link(app), call(app, 'POST', '/series/8/downloads', { episodeId: 1 })])
    expect(answers.map(({ status }) => status)).toEqual([409, 409, 409, 409])
    expect((await call(app, 'GET', '/series/8/downloads')).body).toMatchObject({ episodes: [], blocked: { reason: 'refused', blocksSearch: true } })
    expect(fake.requests).toHaveLength(1)
  })

  it('the daily limit stops the queue with its own notice', async () => {
    const { app, fake, limits } = await appWith()
    await link(app)
    for (let count = 1; count < 50; count += 1) await limits.countDownload()
    await call(app, 'POST', '/series/7/downloads', { allMissing: true })
    const reason = 'Teto diário do AnimesFHD atingido'
    await vi.waitFor(async () => expect((await call(app, 'GET', '/series/7/downloads')).body).toMatchObject({ episodes: [{ episodeId: 103, state: 'failed' }], stopped: { reason, remaining: 33 }, blocked: { reason: 'dailyLimit' } }))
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
    await vi.waitFor(async () => expect((await call(app, 'GET', '/series/7/downloads')).body).toEqual({ episodes: [], stopped: null, blocked: null }))
  })

  it('409 without a link or without a missing episode the site has', async () => {
    const { app } = await appWith({}, { numberings: { 7: { ...dukeNumbering(), episodes: dukeNumbering().episodes.map((episode) => ({ ...episode, state: 'downloaded' })) } } })
    expect((await call(app, 'POST', '/series/7/downloads', { allMissing: true })).status).toBe(409)
    await link(app)
    expect(await call(app, 'POST', '/series/7/downloads', { allMissing: true })).toEqual({ status: 409, body: { error: `nenhum episódio faltando e monitorado está no AnimesFHD (36 episódios em ${DUKE_LINK.name})` } })
  })
})

describe('GET /api/animesfhd/downloads', () => {
  const hangingVideo: FakeAnimesFhdOptions = { answerVideo: (_req, res) => void res.writeHead(200, { 'Content-Type': 'video/mp4' }).write('x') }
  const label = (seasonNumber: number, episodeNumber: number, title: string) => ({ seasonNumber, episodeNumber, title })

  it('an idle server is normal and empty, without asking anyone', async () => {
    const { app, fake, sonarr } = await appWith()
    expect(await call(app, 'GET', '/downloads')).toEqual({ status: 200, body: { site: { state: 'normal', until: null, reason: null }, daily: { used: 0, limit: 50 }, items: [], stoppedSeries: [] } })
    expect([fake.requests, sonarr.calls]).toEqual([[], []])
  })

  it('names the episodes of the queue, reading Sonarr once and the site never', async () => {
    const { app, fake, sonarr } = await appWith(hangingVideo)
    await link(app)
    await call(app, 'POST', '/series/7/downloads', { episodeId: 113 })
    await call(app, 'POST', '/series/7/downloads', { episodeId: 999 })
    await vi.waitFor(async () => expect((await call(app, 'GET', '/downloads')).body.daily.used).toBe(1))
    const [siteRequests, sonarrCalls] = [fake.requests.length, sonarr.calls.length]
    const title = 'The Duke of Death and His Maid'
    expect((await call(app, 'GET', '/downloads')).body.items).toEqual([
      { seriesId: 7, seriesTitle: title, episodeId: 113, episode: label(2, 1, 'Title 13'), state: 'downloading', progress: expect.any(Number), message: null },
      { seriesId: 7, seriesTitle: title, episodeId: 999, episode: null, state: 'queued', progress: null, message: null },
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
      site: { state: 'paused', until: expect.stringMatching(/^\d{4}-.*Z$/), reason: 'o site recusou um vídeo' },
      daily: { used: 1, limit: 50 },
      items: [{ seriesId: 7, seriesTitle: 'The Duke of Death and His Maid', episodeId: 103, episode: label(1, 3, 'Title 3'), state: 'refused', progress: null, message: reason }],
      stoppedSeries: [{ seriesId: 7, seriesTitle: 'The Duke of Death and His Maid', reason, remaining: 33 }],
    }))
  })

  it('tells a refusal of the addon and the daily limit apart', async () => {
    const { app, limits } = await appWith()
    for (let count = 0; count < 50; count += 1) await limits.countDownload()
    expect((await call(app, 'GET', '/downloads')).body).toMatchObject({ site: { state: 'dailyLimit', until: expect.any(String), reason: 'teto de 50 vídeos por dia' }, daily: { used: 50, limit: 50 } })
    await limits.refused('catalogo', null)
    expect((await call(app, 'GET', '/downloads')).body.site).toMatchObject({ state: 'paused', reason: 'o site recusou uma consulta; a busca também espera' })
  })

  it('still shows the queue, without names, when Sonarr does not answer', async () => {
    const { app } = await appWith(hangingVideo, { failWith: 'Sonarr fora do ar' })
    await call(app, 'POST', '/series/7/downloads', { episodeId: 113 })
    expect(await call(app, 'GET', '/downloads')).toMatchObject({ status: 200, body: { items: [{ seriesId: 7, seriesTitle: null, episodeId: 113, episode: null }] } })
  })
})

describe('/api/animesfhd off', () => {
  it('answers 503 and the config says so', async () => {
    const app = await startTestApp()
    opened.push(app)
    expect(await call(app, 'GET', '/search?q=x')).toEqual({ status: 503, body: { error: 'AnimesFHD desligado (ANIMESFHD_DOWNLOAD_DIR ausente)' } })
    expect((await call(app, 'GET', '/downloads')).status).toBe(503)
    expect(JSON.parse((await callApp(app, 'GET', '/api/config')).body).animesfhd).toBe(false)
  })
})
