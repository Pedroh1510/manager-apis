// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import type { CommandStatus, ImportChoice } from '../sonarr/manualImport.js'
import { SonarrImportFileNotFoundError } from '../sonarr/sonarrGateway.js'
import { dukeNumbering, DUKE_LINK, InMemorySeriesLinks, testSite } from '../test/animesFhdFixtures.js'
import { FakeAnimesFhd, fakeMp4, refuseDirectAccess, type FakeAnimesFhdOptions } from '../test/FakeAnimesFhd.js'
import { FakeSonarrGateway, type FakeSonarrData } from '../test/FakeSonarrGateway.js'
import { makeMp4, probeStreams } from '../test/tinyVideo.js'
import { AddonCatalog } from './animesFhdCatalog.js'
import { AnimesFhdError, AnimesFhdRefusedError } from './animesFhdErrors.js'
import { clearLeftovers, importEpisode, type ImportStage } from './episodeImport.js'
import { VIDEO_LIMITS, type VideoLimits } from './videoDownload.js'

/** Episode 13 of the entry. */
const S02E01 = 113
let mp4: Buffer
beforeAll(async () => {
  const path = join(mkdtempSync(join(tmpdir(), 'afhd-')), 'a.mp4')
  await makeMp4(path)
  mp4 = readFileSync(path)
})
const sites: FakeAnimesFhd[] = []
afterEach(async () => void (await Promise.all(sites.splice(0).map((site) => site.close()))))

interface Scenario {
  site?: FakeAnimesFhdOptions
  links?: InMemorySeriesLinks
  hasFile?: boolean
  /** What Sonarr does with the file; by default it takes it. */
  onImport?: (choice: ImportChoice) => void
  command?: CommandStatus
  sonarr?: FakeSonarrData
  downloadDir?: string
  limits?: VideoLimits
}

async function scenario({ site = {}, links = new InMemorySeriesLinks([DUKE_LINK]), hasFile = false, onImport, command, sonarr = {}, downloadDir, limits = { minBytes: 1, maxBytes: 1_000_000 } }: Scenario = {}) {
  const fake = await FakeAnimesFhd.start({ video: mp4, ...site })
  sites.push(fake)
  const dir = downloadDir ?? mkdtempSync(join(tmpdir(), 'afhd-dir-'))
  let imported = hasFile
  const gateway = new FakeSonarrGateway({ numberings: { get 7() { return dukeNumbering(imported ? [S02E01] : []) } }, commandStatus: command, ...sonarr })
  const start = gateway.startManualImport.bind(gateway)
  gateway.startManualImport = async (source, files) => {
    const commandId = await start(source, files)
    if (onImport) onImport(files[0])
    else imported = true
    return commandId
  }
  const stages: ImportStage[] = []
  const { site: client } = await testSite()
  const deps = { site: client, catalog: new AddonCatalog(fake.addonUrl, client), links, sonarr: gateway, downloadDir: dir, accessToken: null, pollMs: 1, limits }
  const run = (episodeId = S02E01, signal = new AbortController().signal) => importEpisode(deps, { seriesId: 7, episodeId }, signal, (stage) => stages.push(stage))
  return { fake, dir, gateway, stages, run }
}

describe('importEpisode', () => {
  it('downloads the matching episode and gives Sonarr an MKV in Portuguese, as WEBDL-720p', async () => {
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
    expect(received?.choice).toEqual({ path: expect.stringMatching(new RegExp(`^${dir}/job-[^/]+/S02E01\\.WEBDL-720p\\.mkv$`)), seriesId: 7, episodeIds: [S02E01], declared: { quality: 'WEBDL-720p', language: 'Portuguese (Brazil)' } })
    expect((await received?.streams)?.streams.map(({ language }) => language)).toEqual([undefined, 'por'])
    // Sonarr runs as another user of the same group, and only the MKV is there to be listed.
    expect([received?.mode, received?.files]).toEqual([0o775, ['S02E01.WEBDL-720p.mkv']])
    expect(received?.fileMode).toBe(0)
    expect([...new Set(stages.map(({ state }) => state))]).toEqual(['downloading', 'converting', 'importing'])
    expect(readdirSync(dir)).toEqual([])
  })

  it('a refusal reaches the caller, tries nothing else and leaves nothing behind', async () => {
    const { fake, dir, gateway, run } = await scenario({ site: { answerVideo: refuseDirectAccess } })
    await expect(run()).rejects.toBeInstanceOf(AnimesFhdRefusedError)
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
      expect(error, message).toBeInstanceOf(AnimesFhdError)
      expect(error, message).not.toBeInstanceOf(AnimesFhdRefusedError)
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
    await expect(unlinked.run()).rejects.toThrow('a série 7 não está ligada ao AnimesFHD')
    const present = await scenario({ hasFile: true })
    await expect(present.run()).rejects.toThrow('o episódio já tem arquivo')
    const unknown = await scenario()
    await expect(unknown.run(999)).rejects.toThrow('o AnimesFHD não tem este episódio')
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
