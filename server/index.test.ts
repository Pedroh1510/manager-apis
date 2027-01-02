// @vitest-environment node
import { createServer } from 'node:net'
import type { AddressInfo } from 'node:net'
import { describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadEnvFileIfPresent, startServer } from './index.js'
import { FakeAniListApi } from './test/FakeAniListApi.js'
import { FakeAnimeListApi } from './test/FakeAnimeListApi.js'
import { FakeLingarrApi } from './test/FakeLingarrApi.js'
import { FakeSonarrApi } from './test/FakeSonarrApi.js'
import { anilistMediaRange } from './test/anilistFixtures.js'

async function freePort(): Promise<number> {
  const probe = createServer()
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const { port } = probe.address() as AddressInfo
  await new Promise((resolve) => probe.close(resolve))
  return port
}

describe('startServer', () => {
  it('logs one json boot line without credentials', async () => {
    const port = await freePort()
    const lines: string[] = []
    const env = {
      PORT: String(port),
      QBITTORRENT_URL: 'http://qbit:8080',
      QBITTORRENT_USER: 'bob-user',
      QBITTORRENT_PASS: 's3cr3t-pass',
    }
    const running = await startServer(env, (line) => lines.push(line))
    await running.close()

    expect(lines).toHaveLength(1)
    const boot = JSON.parse(lines[0])
    expect(boot.port).toBe(port)
    expect(boot.integrations).toEqual({ qbittorrent: true, sonarr: false, sonarrUpload: false, tdarr: false, anilist: true, lingarr: false, translator: false, sonarrSeries: false, mangas: false, animesFhd: false })
    expect(lines[0]).not.toContain('bob-user')
    expect(lines[0]).not.toContain('s3cr3t-pass')
  })

  it('sets a two hour request timeout', async () => {
    const running = await startServer({ PORT: String(await freePort()) }, () => {})
    const timeout = running.server.requestTimeout
    await running.close()
    expect(timeout).toBe(7200000)
  })

  it('listens on the configured port', async () => {
    const port = await freePort()
    const running = await startServer({ PORT: String(port) }, () => {})
    const res = await fetch(`http://127.0.0.1:${port}/api/health`)
    await running.close()
    expect(res.status).toBe(200)
  })

  it('boot line reports sonarr without the api key', async () => {
    const port = await freePort()
    const lines: string[] = []
    const running = await startServer({ PORT: String(port), SONARR_URL: 'http://sonarr:8989', SONARR_API_KEY: 'k3y-abc' }, (line) => lines.push(line))
    await running.close()

    expect(JSON.parse(lines[0]).integrations).toEqual({ qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: true, lingarr: false, translator: false, sonarrSeries: false, mangas: false, animesFhd: false })
    expect(lines[0]).not.toContain('k3y-abc')
  })

  it('boot wires the tdarr gateway from config', async () => {
    const lines: string[] = []
    const withTdarr = await startServer({ PORT: String(await freePort()), TDARR_URL: 'http://127.0.0.1:1', TDARR_API_KEY: 'k-tdarr' }, (line) => lines.push(line))
    const tdarrAnswer = await fetch(`http://127.0.0.1:${(withTdarr.server.address() as AddressInfo).port}/api/tdarr/overview`)
    await withTdarr.close()
    const withoutTdarr = await startServer({ PORT: String(await freePort()) }, (line) => lines.push(line))
    const offAnswer = await fetch(`http://127.0.0.1:${(withoutTdarr.server.address() as AddressInfo).port}/api/tdarr/overview`)
    await withoutTdarr.close()

    expect([tdarrAnswer.status, offAnswer.status]).toEqual([502, 503])
    const boots = lines.filter((line) => line.includes('server started')).map((line) => JSON.parse(line).integrations.tdarr)
    expect(boots).toEqual([true, false])
    expect(lines.join('\n')).not.toContain('k-tdarr')
  })

  it('boot wires animesfhd, clears what a dead process left and does not log the token', async () => {
    const lines: string[] = []
    const downloadDir = mkdtempSync(join(tmpdir(), 'manager-apis-afhd-'))
    mkdirSync(join(downloadDir, 'job-old'))
    const env = {
      PORT: String(await freePort()), DATA_DIR: mkdtempSync(join(tmpdir(), 'manager-apis-data-')), SONARR_URL: 'http://127.0.0.1:1', SONARR_API_KEY: 'k',
      ANIMESFHD_DOWNLOAD_DIR: downloadDir, ANIMESFHD_ACCESS_TOKEN: 't0ken-abc',
    }
    const running = await startServer(env, (line) => lines.push(line))
    const answer = await fetch(`http://127.0.0.1:${env.PORT}/api/animesfhd/series/7/link`)
    const body = await answer.json()
    await running.close()

    expect(body).toEqual({ link: null })
    expect(JSON.parse(lines[0]).integrations.animesFhd).toBe(true)
    expect(readdirSync(downloadDir)).toEqual([])
    expect(lines.join()).not.toContain('t0ken-abc')
  })

  it('boot wires the lingarr gateway from config', async () => {
    const lines: string[] = []
    const series = { id: 1, title: 'The Wire', sortTitle: 'the wire', year: 2002, status: 'ended', seasons: [], qualityProfileId: 22 }
    const sonarr = await FakeSonarrApi.start({ series: [series], qualityProfiles: [{ id: 22, name: 'Any · EN + tradução' }] })
    const env = { PORT: String(await freePort()), SONARR_URL: sonarr.url, SONARR_API_KEY: 'k', LINGARR_URL: 'http://127.0.0.1:1' }
    const running = await startServer(env, (line) => lines.push(line))
    const answer = await fetch(`http://127.0.0.1:${(running.server.address() as AddressInfo).port}/api/language-mode/series/1`)
    const body = (await answer.json()) as { warning: string }
    await running.close()
    await sonarr.close()

    expect(body.warning).toContain('Lingarr indisponível em http://127.0.0.1:1')
    expect(JSON.parse(lines[0]).integrations.lingarr).toBe(true)
  })

  it('boot wires the translator from config', async () => {
    const lines: string[] = []
    const env = { PORT: String(await freePort()), LINGARR_URL: 'http://127.0.0.1:1', TRADUTOR_URL: 'http://127.0.0.1:1' }
    const running = await startServer(env, (line) => lines.push(line))
    const answer = await fetch(`http://127.0.0.1:${(running.server.address() as AddressInfo).port}/api/translations/translator`)
    const body = (await answer.json()) as { state: string }
    await running.close()

    expect(body.state).toBe('offline')
    expect(JSON.parse(lines[0]).integrations).toMatchObject({ lingarr: true, translator: true })
  })

  it('server wires the anilist gateway', async () => {
    const anilist = await FakeAniListApi.start({ pages: [anilistMediaRange(1, 2)] })
    const lines: string[] = []
    const running = await startServer({ PORT: String(await freePort()), ANILIST_URL: anilist.url }, (line) => lines.push(line))
    const answer = await fetch(`http://127.0.0.1:${(running.server.address() as AddressInfo).port}/api/anime/seasons/2026/fall`)
    const body = (await answer.json()) as { items: unknown[] }
    await running.close()
    await anilist.close()

    expect(answer.status).toBe(200)
    expect(body.items).toHaveLength(2)
    expect(anilist.requests.map(({ variables }) => variables)).toEqual([{ season: 'FALL', seasonYear: 2026, formats: ['TV', 'TV_SHORT'], page: 1 }])
    expect(JSON.parse(lines[0]).integrations.anilist).toBe(true)
  })

  it('server wires the anime id list and Sonarr into the situation route', async () => {
    const [anilist, animeList, sonarr] = await Promise.all([
      FakeAniListApi.start({ pages: [[{ ...anilistMediaRange(1, 1)[0], id: 182255 }]] }),
      FakeAnimeListApi.start(),
      FakeSonarrApi.start({ series: [{ id: 7, tvdbId: 424536, title: 'Frieren', sortTitle: 'frieren', year: 2023, status: 'continuing', seasons: [{ seasonNumber: 2, monitored: false }] }] }),
    ])
    const env = {
      PORT: String(await freePort()), ANILIST_URL: anilist.url, ANIME_LIST_URL: animeList.url, SONARR_URL: sonarr.url, SONARR_API_KEY: 'k',
      DATA_DIR: mkdtempSync(join(tmpdir(), 'manager-apis-data-')),
    }
    const running = await startServer(env, () => {})
    const answer = await fetch(`http://127.0.0.1:${env.PORT}/api/anime/seasons/2026/fall/sonarr`)
    const body = await answer.json()
    await Promise.all([running.close(), anilist.close(), animeList.close(), sonarr.close()])

    expect(body).toEqual({ situations: { 182255: { kind: 'seasonUnmonitored', seriesId: 7, seasonNumber: 2 } } })
  })

  it('checks the imported files only with SCHEDULED_ROUNDS=on and Sonarr', async () => {
    const bootWith = async (env: Record<string, string>) => {
      const sonarr = await FakeSonarrApi.start()
      const lines: string[] = []
      const dataDir = mkdtempSync(join(tmpdir(), 'manager-apis-data-'))
      const running = await startServer({ PORT: String(await freePort()), DATA_DIR: dataDir, SONARR_URL: sonarr.url, SONARR_API_KEY: 'k', ...env }, (line) => lines.push(line), { firstCheckDelayMs: 0 })
      await new Promise((resolve) => setTimeout(resolve, 150))
      await running.close()
      await sonarr.close()
      return { asked: sonarr.requests.length > 0, rounds: lines.filter((line) => line.includes('nothing to translate round')).length }
    }
    expect(await bootWith({ SCHEDULED_ROUNDS: 'on' })).toEqual({ asked: true, rounds: 1 })
    // A dev server may point at the real Sonarr, with a record of its own.
    expect(await bootWith({})).toEqual({ asked: false, rounds: 0 })
    expect(await bootWith({ SCHEDULED_ROUNDS: 'on', SONARR_URL: '' })).toEqual({ asked: false, rounds: 0 })
  })

  it('the round marks the series left pending by a previous run', async () => {
    const series = { id: 7, title: 'Frieren', sortTitle: 'frieren', year: 2023, status: 'continuing', seasons: [], qualityProfileId: 22 }
    const sonarr = await FakeSonarrApi.start({ series: [series], qualityProfiles: [{ id: 22, name: 'Any · EN + tradução' }] })
    const lingarr = await FakeLingarrApi.start({ shows: [{ id: 70, sonarrId: 7, title: 'Frieren', includeInTranslation: false }] })
    const dataDir = mkdtempSync(join(tmpdir(), 'manager-apis-data-'))
    const record = join(dataDir, 'pending-translation-marks.json')
    writeFileSync(record, '{"seriesIds":[7]}')
    const env = { PORT: String(await freePort()), DATA_DIR: dataDir, SONARR_URL: sonarr.url, SONARR_API_KEY: 'k', LINGARR_URL: lingarr.url, SCHEDULED_ROUNDS: 'on' }
    const running = await startServer(env, () => {}, { firstCheckDelayMs: 0 })
    await vi.waitFor(() => expect(JSON.parse(readFileSync(record, 'utf8'))).toEqual({ seriesIds: [] }))
    await Promise.all([running.close(), sonarr.close(), lingarr.close()])

    expect(lingarr.requests.filter(({ method }) => method === 'POST')).toMatchObject([{ path: '/api/media/include', body: { mediaType: 'Show', id: 70, include: true } }])
  })

  it('the round asks lingarr for a marked episode', async () => {
    const root = mkdtempSync(join(tmpdir(), 'manager-apis-tv-'))
    const path = join(root, 'Ryddel')
    mkdirSync(path)
    writeFileSync(join(path, 'S01E01.mkv'), '12345')
    const series = { id: 7, title: 'Ryddel', path, sortTitle: 'ryddel', year: 2026, status: 'ended', seasons: [], qualityProfileId: 21 }
    const sonarr = await FakeSonarrApi.start({
      series: [series], qualityProfiles: [{ id: 21, name: 'Any · Legenda pt-BR' }],
      episodes: [{ id: 30, seasonNumber: 1, episodeNumber: 1, title: 'T', hasFile: true, monitored: true, episodeFileId: 9 }],
      episodeFiles: [{ id: 9, size: 5, path: join(path, 'S01E01.mkv'), dateAdded: '2020-01-01T00:00:00Z', mediaInfo: { subtitles: 'eng' } }],
    })
    const lingarr = await FakeLingarrApi.start({ shows: [{ id: 70, sonarrId: 7, title: 'Ryddel', includeInTranslation: false, seasons: [{ episodes: [{ id: 700, sonarrId: 30, fileName: 'S01E01' }] }] }] })
    const dataDir = mkdtempSync(join(tmpdir(), 'manager-apis-data-'))
    writeFileSync(join(dataDir, 'episodios-com-traducao.json'), JSON.stringify({ episodes: [{ seriesId: 7, episodeId: 30, title: 'x', replacedFileId: null, markedAt: 'a', request: null, withoutEnglish: null }] }))
    const env = { PORT: String(await freePort()), DATA_DIR: dataDir, SONARR_URL: sonarr.url, SONARR_API_KEY: 'k', LINGARR_URL: lingarr.url, SONARR_SERIES_DIR: root, SCHEDULED_ROUNDS: 'on' }
    const running = await startServer(env, () => {}, { firstCheckDelayMs: 0 })
    const posts = () => lingarr.requests.filter(({ method }) => method === 'POST')
    await vi.waitFor(() => expect(posts()).toHaveLength(1))
    await Promise.all([running.close(), sonarr.close(), lingarr.close()])

    expect(posts()).toMatchObject([{ path: '/api/webhook/sonarr', body: { episodes: [{ id: 30 }] } }])
  })

  describe('extracted subtitles', () => {
    /** One round over a real folder with a video, its english subtitle and a copy of its thai track. */
    async function runRound(envOf: (root: string) => Record<string, string>) {
      const root = mkdtempSync(join(tmpdir(), 'manager-apis-tv-'))
      const path = join(root, 'Primal')
      mkdirSync(path)
      for (const name of ['S01E01.mkv', 'S01E01.en.srt', 'S01E01.th.srt']) writeFileSync(join(path, name), '12345')
      const series = { id: 7, title: 'Primal', path, sortTitle: 'primal', year: 2019, status: 'ended', seasons: [], qualityProfileId: 22 }
      const sonarr = await FakeSonarrApi.start({
        series: [series], qualityProfiles: [{ id: 22, name: 'Any · EN + tradução' }],
        episodes: [{ id: 1, seasonNumber: 1, episodeNumber: 1, title: 'T', hasFile: true, monitored: true, episodeFileId: 9 }],
        episodeFiles: [{ id: 9, size: 5, path: join(path, 'S01E01.mkv'), dateAdded: '2020-01-01T00:00:00Z', mediaInfo: { subtitles: 'eng/tha' } }],
      })
      const lines: string[] = []
      const env = { PORT: String(await freePort()), DATA_DIR: mkdtempSync(join(tmpdir(), 'manager-apis-data-')), SONARR_URL: sonarr.url, SONARR_API_KEY: 'k', SCHEDULED_ROUNDS: 'on', ...envOf(root) }
      const running = await startServer(env, (line) => lines.push(line), { firstCheckDelayMs: 0 })
      // The check of imported files is the last step of the round.
      await vi.waitFor(() => expect(lines.join('\n')).toContain('nothing to translate round'))
      await Promise.all([running.close(), sonarr.close()])
      return { left: readdirSync(path).sort(), log: lines.join('\n') }
    }

    it('the round deletes the copies', async () => {
      const { left } = await runRound((root) => ({ SONARR_SERIES_DIR: root }))
      expect(left).toEqual(['S01E01.en.srt', 'S01E01.mkv'])
    })

    it('is off without SONARR_SERIES_DIR', async () => {
      const { left, log } = await runRound(() => ({}))
      expect(left).toHaveLength(3)
      expect(log).not.toContain('extracted subtitles')
    })

    it('a series folder that does not exist skips only this step', async () => {
      const { left, log } = await runRound((root) => ({ SONARR_SERIES_DIR: join(root, 'missing') }))
      expect(left).toHaveLength(3)
      expect(log).toContain('extracted subtitles round failed')
    })
  })

  it('loads a local .env only when the file exists, without overriding the environment', () => {
    const dir = mkdtempSync(join(tmpdir(), 'manager-apis-env-'))
    const file = join(dir, '.env')
    writeFileSync(file, 'MANAGER_APIS_TEST_FROM_FILE=file\nMANAGER_APIS_TEST_PRESET=file\n')
    process.env.MANAGER_APIS_TEST_PRESET = 'environment'

    expect(loadEnvFileIfPresent(join(dir, 'missing.env'))).toBe(false)
    expect(loadEnvFileIfPresent(file)).toBe(true)
    expect(process.env.MANAGER_APIS_TEST_FROM_FILE).toBe('file')
    expect(process.env.MANAGER_APIS_TEST_PRESET).toBe('environment')
    delete process.env.MANAGER_APIS_TEST_FROM_FILE
    delete process.env.MANAGER_APIS_TEST_PRESET
  })
})
