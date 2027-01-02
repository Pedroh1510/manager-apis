// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { CommandStatus, ImportChoice } from '../sonarr/manualImport.js'
import { SonarrImportFileNotFoundError } from '../sonarr/sonarrGateway.js'
import { FakeFenixFlix, FENIX_TOKEN, type FakeFenixFlixOptions } from '../test/FakeFenixFlix.js'
import { dukeNumbering, DUKE_IMDB, DUKE_LINK, InMemorySeriesLinks, testSite } from '../test/animesFhdFixtures.js'
import { FakeAnimesFhd, fakeMp4, refuseDirectAccess, type FakeAnimesFhdOptions } from '../test/FakeAnimesFhd.js'
import { FakeSonarrGateway, type FakeSonarrData } from '../test/FakeSonarrGateway.js'
import { makeMp4, probeStreams } from '../test/tinyVideo.js'
import { AddonCatalog } from './animesFhdCatalog.js'
import { DubbedSiteError, NoDubbedEpisodeError, SiteRefusedError } from './siteErrors.js'
import { FENIXFLIX, type DubbedSourceId } from './dubbedSources.js'
import { clearLeftovers, importEpisode, type ImportStage } from './episodeImport.js'
import { FenixFlixAddon } from './fenixFlixCatalog.js'
import { VIDEO_LIMITS, type VideoLimits } from './videoDownload.js'

/** Episode 13 of the entry. */
const S02E01 = 113
let mp4: Buffer
beforeAll(async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'afhd-')), 'a.mp4')
  await makeMp4(path)
  mp4 = readFileSync(path)
})
const sites: { close(): Promise<void> }[] = []
afterEach(async () => void (await Promise.all(sites.splice(0).map((site) => site.close()))))

interface Scenario {
  site?: FakeAnimesFhdOptions
  fenix?: FakeFenixFlixOptions
  /** Null, as by default, is a series that only AnimesFHD serves. */
  imdbId?: string | null
  links?: InMemorySeriesLinks
  hasFile?: boolean
  /** What Sonarr does with the file; by default it takes it. */
  onImport?: (choice: ImportChoice) => void
  command?: CommandStatus
  sonarr?: FakeSonarrData
  downloadDir?: string
  limits?: VideoLimits
}

async function scenario({ site = {}, fenix: fenixOptions = {}, imdbId = null, links = new InMemorySeriesLinks([DUKE_LINK]), hasFile = false, onImport, command, sonarr = {}, downloadDir, limits = { minBytes: 1, maxBytes: 1_000_000 } }: Scenario = {}) {
  const source: DubbedSourceId = imdbId === null ? 'animesfhd' : 'fenixflix'
  const fake = await FakeAnimesFhd.start({ video: mp4, ...site })
  sites.push(fake)
  const dir = downloadDir ?? mkdtempSync(join(tmpdir(), 'afhd-dir-'))
  let imported = hasFile
  const gateway = new FakeSonarrGateway({ numberings: { get 7() { return dukeNumbering(imported ? [S02E01] : [], [], imdbId) } }, commandStatus: command, ...sonarr })
  const start = gateway.startManualImport.bind(gateway)
  gateway.startManualImport = async (source, files) => {
    const commandId = await start(source, files)
    if (onImport) onImport(files[0])
    else imported = true
    return commandId
  }
  const stages: ImportStage[] = []
  const { site: client, limits: reserveLimits } = await testSite()
  const fenix = await FakeFenixFlix.start({ video: mp4, ...fenixOptions })
  sites.push(fenix)
  const { site: fenixClient, limits: fenixLimits } = await testSite({}, FENIXFLIX)
  const deps = {
    fenixFlix: { catalog: new FenixFlixAddon(fenix.url, fenixClient), site: fenixClient },
    animesFhd: { catalog: new AddonCatalog(fake.addonUrl, client), links, site: client, accessToken: 'afhd-key' },
    sonarr: gateway, downloadDir: dir, pollMs: 1, limits,
  }
  const run = (episodeId = S02E01, signal = new AbortController().signal) => importEpisode(deps, { seriesId: 7, episodeId, source }, signal, (stage) => stages.push(stage))
  return { fake, fenix, fenixLimits, reserveLimits, dir, gateway, stages, run }
}

describe('importEpisode', () => {
  it('downloads the matching episode and gives Sonarr an MKV in Portuguese, with the measured resolution', async () => {
    let received: { choice: ImportChoice; streams: Promise<Awaited<ReturnType<typeof probeStreams>>>; mode: number; fileMode: number; files: string[] } | undefined
    let isTaken = false
    const { fake, dir, stages, run } = await scenario({
      sonarr: { numberings: { get 7() { return dukeNumbering(isTaken ? [S02E01] : []) } } },
      onImport: (choice) => {
        const folder = join(choice.path, '..')
        // Sonarr moves the file away; the copy is looked at after the folder is gone.
        const copy = join(mkdtempSync(join(tmpdir(), 'tv-')), 'x.mkv')
        writeFileSync(copy, readFileSync(choice.path))
        received = { choice, streams: probeStreams(copy), mode: statSync(folder).mode & 0o777, fileMode: statSync(choice.path).mode & 0o111, files: readdirSync(folder) }
        isTaken = true
      },
    })
    await run()
    expect(fake.requests.map(({ path }) => path)).toContain('/stremio/stream/series/afhd:1571779894047989:9013.json')
    expect(received?.choice).toEqual({ path: expect.stringMatching(new RegExp(`^${dir}/job-[^/]+/S02E01\\.WEBDL-480p\\.mkv$`)), seriesId: 7, episodeIds: [S02E01], declared: { quality: 'WEBDL-480p', language: 'Portuguese (Brazil)' } })
    expect((await received?.streams)?.streams.map(({ language }) => language)).toEqual([undefined, 'por'])
    // Sonarr runs as another user of the same group, and only the MKV is there to be listed.
    expect([received?.mode, received?.files]).toEqual([0o775, ['S02E01.WEBDL-480p.mkv']])
    expect(received?.fileMode).toBe(0)
    expect([...new Set(stages.map(({ state }) => state))]).toEqual(['downloading', 'converting', 'importing'])
    expect(readdirSync(dir)).toEqual([])
  })

  it('a refusal reaches the caller, tries nothing else and leaves nothing behind', async () => {
    const { fake, dir, gateway, run } = await scenario({ site: { answerVideo: refuseDirectAccess } })
    await expect(run()).rejects.toBeInstanceOf(SiteRefusedError)
    expect(fake.videoRequests).toBe(1)
    expect(gateway.calls.some((call) => call.startsWith('startManualImport'))).toBe(false)
    expect(readdirSync(dir)).toEqual([])
  })

  it('a file that is not the episode is a failure of the episode: nothing is imported, nothing stays', async () => {
    const withRuntime = (runtimeSeconds: number): FakeSonarrData => ({ numberings: { 7: { ...dukeNumbering(), episodes: dukeNumbering().episodes.map((episode) => ({ ...episode, runtimeSeconds })) } } })
    const failures: [Scenario, string][] = [
      [{ site: { answerVideo: (_req, res) => void res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(mp4) } }, 'não é um vídeo'],
      [{ site: { video: Buffer.from('MZ an executable') } }, 'não é um MP4'],
      [{ limits: VIDEO_LIMITS }, 'menor que o mínimo de 20 MB'],
      [{ limits: { minBytes: 1, maxBytes: 100 } }, 'maior que o limite'],
      [{ site: { video: fakeMp4(5000) } }, 'não consegui ler o vídeo baixado'],
      [{ sonarr: withRuntime(1440) }, 'duração fora do esperado'],
    ]
    for (const [options, message] of failures) {
      const { dir, gateway, run } = await scenario(options)
      const error = await run().catch((failure: unknown) => failure as Error)
      expect(error, message).toBeInstanceOf(DubbedSiteError)
      expect(error, message).not.toBeInstanceOf(SiteRefusedError)
      expect((error as Error).message).toContain(message)
      expect(gateway.calls.some((call) => call.startsWith('startManualImport'))).toBe(false)
      expect(readdirSync(dir)).toEqual([])
    }
  })

  it('cleans the folder after a failed import and a stop', async () => {
    const failed = await scenario({ command: { state: 'failed', message: 'No files' } })
    await expect(failed.run()).rejects.toThrow('o Sonarr não importou o arquivo: No files')
    const stop = new AbortController()
    const stopped = await scenario({ site: { answerVideo: (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'video/mp4' }).write('x')
      setTimeout(() => stop.abort(), 20)
    } } })
    await expect(stopped.run(S02E01, stop.signal)).rejects.toThrow()
    for (const { dir } of [failed, stopped]) expect(readdirSync(dir)).toEqual([])
  })

  it('does not trust a finished command: the episode must have the file', async () => {
    const { run } = await scenario({ onImport: () => {} })
    await expect(run()).rejects.toThrow('o Sonarr terminou a importação, mas o episódio continua sem arquivo')
  })

  it('says so when Sonarr does not see the folder', async () => {
    const source = { kind: 'folder', folder: '/x' } as const
    const { run } = await scenario({ sonarr: { numberings: { 7: dukeNumbering() }, writeError: new SonarrImportFileNotFoundError(source, '/x/a.mkv') } })
    await expect(run()).rejects.toThrow('o Sonarr não vê a pasta de download')
  })

  it('asks the site for nothing when there is no reason to', async () => {
    const unlinked = await scenario({ links: new InMemorySeriesLinks() })
    await expect(unlinked.run()).rejects.toThrow('a série não tem id do IMDb no Sonarr')
    const present = await scenario({ hasFile: true })
    await expect(present.run()).rejects.toThrow('o episódio já tem arquivo')
    const unknown = await scenario()
    await expect(unknown.run(999)).rejects.toThrow('o episódio não existe mais na série')
    const noRuntime = await scenario({ sonarr: { numberings: { 7: { ...dukeNumbering(), episodes: dukeNumbering().episodes.map((episode) => ({ ...episode, runtimeSeconds: null })) } } } })
    await expect(noRuntime.run()).rejects.toThrow('o Sonarr não informa a duração do episódio nem a da série')
    for (const { fake } of [unlinked, present, unknown, noRuntime]) expect(fake.requests.filter(({ path }) => path.includes('/stream/'))).toEqual([])
  })

  it('creates its own folder, but not the mount above it', async () => {
    const mount = mkdtempSync(join(tmpdir(), 'downloads-'))
    const ready = await scenario({ downloadDir: join(mount, 'animesfhd') })
    await ready.run()
    expect(existsSync(join(mount, 'animesfhd'))).toBe(true)
    const unmounted = await scenario({ downloadDir: join(mount, 'nada', 'animesfhd') })
    await expect(unmounted.run()).rejects.toThrow('confira o volume')
  })
})

describe('importEpisode from FenixFlix', () => {
  const imdbId = DUKE_IMDB
  const reserveRequests = (fake: FakeAnimesFhd) => fake.requests.length

  it('takes the dubbed stream, by the numbers of Sonarr, and never asks the reserve', async () => {
    const { fake, fenix, gateway, stages, run } = await scenario({ imdbId })
    await run()
    expect(fenix.requests.map(({ path }) => path)).toEqual([`/stream/series/${DUKE_IMDB}:2:1.json`, `/link?token=${FENIX_TOKEN}`, `/cdn/video.mp4?token=${FENIX_TOKEN}`])
    expect(reserveRequests(fake)).toBe(0)
    expect(gateway.calls.find((call) => call.startsWith('startManualImport'))).toContain('"declared":{"quality":"WEBDL-480p","language":"Portuguese (Brazil)"}')
    expect(stages.some((stage) => 'source' in stage && stage.source === 'animesfhd')).toBe(false)
  })

  it('says who it is in both sources, and gives the key of AnimesFHD to nobody else', async () => {
    const { fake, fenix, run } = await scenario({ imdbId, fenix: { dubbed: [] } })
    await run()
    const agents = [...fake.requests, ...fenix.requests].map(({ headers }) => headers['user-agent'])
    expect(new Set(agents)).toEqual(new Set(['manager-apis/0.0.0']))
    expect(fenix.requests.every(({ headers }) => headers.authorization === undefined)).toBe(true)
  })

  it('without a dubbed stream, a linked series goes to the reserve', async () => {
    const { fake, fenix, stages, run } = await scenario({ imdbId, fenix: { dubbed: ['1:1'] } })
    await run()
    expect([fenix.videoRequests, fake.videoRequests]).toEqual([0, 1])
    expect(stages[0]).toEqual({ state: 'downloading', progress: 0, source: 'animesfhd' })
  })

  it('without a dubbed stream and without a link, it is not available', async () => {
    const { fake, run } = await scenario({ imdbId, fenix: { dubbed: [] }, links: new InMemorySeriesLinks() })
    const error = await run().catch((failure: unknown) => failure)
    expect(error).toBeInstanceOf(NoDubbedEpisodeError)
    expect((error as Error).message).toBe('o FenixFlix não tem este episódio dublado e a série não está ligada ao AnimesFHD')
    expect(reserveRequests(fake)).toBe(0)
  })

  it('does not ask a reserve that is paused or over its limit, and says why', async () => {
    const paused = await scenario({ imdbId, fenix: { dubbed: [] } })
    await paused.reserveLimits.refused('video', null)
    await expect(paused.run()).rejects.toThrow(/a reserva não pôde ser usada: AnimesFHD recusou; tente depois de/)
    const full = await scenario({ imdbId, fenix: { dubbed: [] } })
    for (let count = 0; count < 50; count += 1) await full.reserveLimits.countDownload()
    const error = await full.run().catch((failure: unknown) => failure)
    expect(error).toBeInstanceOf(NoDubbedEpisodeError)
    expect((error as Error).message).toContain('Teto diário do AnimesFHD atingido')
    for (const { fake } of [paused, full]) expect(reserveRequests(fake)).toBe(0)
  })

  it('an episode neither has dubbed is not available', async () => {
    const { run } = await scenario({ imdbId, fenix: { dubbed: [] }, site: { streams: { streams: [{ title: 'Player 1 • Legendado', url: 'https://x/a' }] } } })
    const error = await run().catch((failure: unknown) => failure)
    expect(error).toBeInstanceOf(NoDubbedEpisodeError)
    expect((error as Error).message).toBe('o FenixFlix não tem este episódio dublado, nem o AnimesFHD')
  })

  it('a FenixFlix that refuses, fails or answers nonsense never reaches the reserve', async () => {
    const answers: [FakeFenixFlixOptions, boolean][] = [
      ...[403, 429, 503].map((status): [FakeFenixFlixOptions, boolean] => [{ answerAddon: (_req, res) => void res.writeHead(status).end() }, true]),
      [{ answerAddon: (_req, res) => void res.writeHead(500).end() }, false],
      [{ answerAddon: (_req, res) => void res.destroy() }, false],
      [{ answerAddon: (_req, res) => void res.end('<html>') }, false],
      [{ answerAddon: (_req, res) => void res.end('{}') }, false],
      [{ answerVideo: (_req, res) => void res.writeHead(403).end() }, true],
      [{ video: Buffer.from('MZ an executable') }, false],
    ]
    for (const [fenix, isRefusal] of answers) {
      const { fake, fenixLimits, reserveLimits, dir, run } = await scenario({ imdbId, fenix })
      const error = await run().catch((failure: unknown) => failure)
      expect(error).toBeInstanceOf(DubbedSiteError)
      expect(error).not.toBeInstanceOf(NoDubbedEpisodeError)
      expect(error instanceof SiteRefusedError).toBe(isRefusal)
      expect((error as Error).message).not.toContain(FENIX_TOKEN)
      if (isRefusal) expect(fenixLimits.readBlock()?.reason).toBe('refused')
      expect([reserveRequests(fake), reserveLimits.readBlock(), readdirSync(dir)]).toEqual([0, null, []])
    }
  })

  it('a refusal of the reserve pauses only the reserve', async () => {
    const { fenixLimits, reserveLimits, run } = await scenario({ imdbId, fenix: { dubbed: [] }, site: { answerVideo: refuseDirectAccess } })
    await expect(run()).rejects.toThrow('AnimesFHD recusou o download')
    expect([fenixLimits.readBlock(), reserveLimits.readBlock()?.reason]).toEqual([null, 'refused'])
    expect([fenixLimits.readDaily().used, reserveLimits.readDaily().used]).toEqual([0, 1])
  })

  it('leaves out an episode that stopped being monitored while it waited', async () => {
    const { fenix, run } = await scenario({ imdbId, sonarr: { numberings: { 7: dukeNumbering([], [S02E01], imdbId) } } })
    await expect(run()).rejects.toThrow('o episódio não está monitorado')
    expect(fenix.requests).toEqual([])
  })
})

describe('clearLeftovers', () => {
  it('removes only the folders a dead process left', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'afhd-dir-'))
    mkdirSync(join(dir, 'job-1'))
    writeFileSync(join(dir, 'job-1', 'video.mp4'), 'x')
    writeFileSync(join(dir, 'other.mkv'), 'x')
    await clearLeftovers(dir)
    expect(readdirSync(dir)).toEqual(['other.mkv'])
    await clearLeftovers(join(dir, 'missing'))
  })
})
