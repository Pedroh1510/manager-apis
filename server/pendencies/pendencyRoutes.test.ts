// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createJsonLogger } from '../logger.js'
import type { HandledImport } from '../nothingToTranslate/handledImports.js'
import type { RawTorrent } from '../qbittorrent/summarizeTorrents.js'
import { callApp } from '../test/callApp.js'
import { FakeBlockedChaptersGateway } from '../test/FakeBlockedChaptersGateway.js'
import { FakeImportedFilesGateway } from '../test/FakeImportedFilesGateway.js'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import { FakeQbittorrentGateway } from '../test/FakeQbittorrentGateway.js'
import { FakeTdarrGateway } from '../test/FakeTdarrGateway.js'
import { InMemoryHandledImports } from '../test/InMemoryHandledImports.js'
import { InMemoryTranslatedEpisodes } from '../test/InMemoryTranslatedEpisodes.js'
import { startTestApp, type TestApp } from '../test/startTestApp.js'
import { FileIgnoredPendencies } from './ignoredPendencies.js'
import type { PendencyReport } from './pendencyReport.js'

const DAY_S = 24 * 60 * 60
const nowS = () => Math.floor(Date.now() / 1000)
const torrent = (hash: string, progress = 0.1): RawTorrent => ({
  hash, name: `Torrent ${hash}`, state: 'stalledDL', progress, dlspeed: 0, eta: 8640000, category: 'tv-sonarr', added_on: nowS() - 5 * DAY_S, last_activity: nowS() - 2 * DAY_S,
})
const kept: HandledImport = {
  fileId: 900, seriesId: 217, episodeIds: [5], title: 'Chuhai Lips - S01E03', release: 'x', action: 'kept', reason: 'r', checkedAt: new Date().toISOString(), attempts: 1, isFinal: true, grabId: null,
}
const keptFile = { id: 900, seriesId: 217, seriesTitle: 'Chuhai Lips', path: '/tv/a.mkv', release: 'x', subtitles: [], episodes: [], monitored: true, importedAt: '2026-12-31T12:00:00Z' }

let app: TestApp | undefined
let dataDir: string

beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), 'pendencies-'))
})

afterEach(async () => {
  await app?.close()
  app = undefined
})

/** Each boot is a deploy: what stays is only what is in `dataDir`. */
async function boot(gateways: Parameters<typeof startTestApp>[0]) {
  await app?.close()
  app = await startTestApp({
    lingarr: new FakeLingarrGateway(), qbittorrent: new FakeQbittorrentGateway(), tdarr: new FakeTdarrGateway(), importedFiles: new FakeImportedFilesGateway(), blockedChapters: new FakeBlockedChaptersGateway(),
    ignoredPendencies: new FileIgnoredPendencies(dataDir, createJsonLogger(() => {})), ...gateways,
  })
}

async function read(): Promise<PendencyReport> {
  const res = await callApp(app!, 'GET', '/api/pendencies')
  expect(res.status).toBe(200)
  return JSON.parse(res.body) as PendencyReport
}

const groupOf = (report: PendencyReport, type: string) => report.groups.find((group) => group.type === type)!
const setIgnored = (key: unknown, ignored: unknown) => callApp(app!, 'PUT', '/api/pendencies/ignored', { key, ignored })

describe('/api/pendencies', () => {
  it('groups the pendencies by type and counts them', async () => {
    const date = new Date().toISOString()
    const failed = { id: 1, episodeId: 70, title: 'Primal', targetLanguage: 'pt', status: 'failed' as const, createdAt: date, updatedAt: date, completedAt: null, errorMessage: null }
    const blocked = { idBlockedChapter: 8, idMangaConnector: 3, idPlugin: 'tcb', idChapterPlugin: 'c', volume: '1', reason: null, createdAt: date, idManga: 4, mangaTitle: 'Frieren' }
    await boot({
      handledImports: new InMemoryHandledImports([kept]), importedFiles: new FakeImportedFilesGateway({ files: [keptFile] }), lingarr: new FakeLingarrGateway({ translations: [failed] }),
      qbittorrent: new FakeQbittorrentGateway({ torrents: [torrent('a'), torrent('b')] }), tdarr: new FakeTdarrGateway({ transcodeErrors: [{ file: '/tv/x.mkv', library: 'series', date }] }),
      blockedChapters: new FakeBlockedChaptersGateway({ blocked: [blocked] }),
    })
    const report = await read()
    expect(report.groups.map(({ type, state, items }) => [type, state, items.map(({ title }) => title)])).toEqual([
      ['nothing_to_translate', 'ok', ['Chuhai Lips - S01E03']],
      ['failed_translation', 'ok', ['Primal']],
      ['stalled_torrent', 'ok', ['Torrent a', 'Torrent b']],
      ['transcode_error', 'ok', ['x.mkv']],
      ['blocked_chapter', 'ok', ['Frieren - Capítulo 1']],
    ])
    expect(report.count).toBe(6)
  })

  it('an Episódio com tradução without English shows once, next to the kept files', async () => {
    const withoutEnglish = { fileId: 901, reason: 'sem inglês', since: new Date().toISOString() }
    const marked = { seriesId: 7, episodeId: 30, title: 'Ryddel - S01E12', replacedFileId: null, markedAt: '', request: null, withoutEnglish }
    const sameAsKept = { ...marked, seriesId: 217, episodeId: 5, title: kept.title, withoutEnglish: { ...withoutEnglish, fileId: 900 } }
    await boot({
      handledImports: new InMemoryHandledImports([kept]), importedFiles: new FakeImportedFilesGateway({ files: [keptFile] }), translatedEpisodes: new InMemoryTranslatedEpisodes([marked, sameAsKept]),
    })
    const report = await read()
    expect(groupOf(report, 'nothing_to_translate').items.map(({ title }) => title)).toEqual([kept.title, 'Ryddel - S01E12'])
    expect(report.count).toBe(2)
  })

  it('a service that is down only makes its own group unavailable', async () => {
    await boot({ qbittorrent: new FakeQbittorrentGateway({ torrents: [torrent('a')] }), tdarr: new FakeTdarrGateway({ failWith: 'Tdarr fora' }) })
    const report = await read()
    expect(groupOf(report, 'transcode_error')).toEqual({ type: 'transcode_error', state: 'unavailable', reason: 'Tdarr fora', items: [], ignored: [] })
    expect(report.count).toBe(1)
    expect(app!.logLines.map((line) => JSON.parse(line) as object)).toEqual([expect.objectContaining({ level: 'error', msg: 'pendency source failed', type: 'transcode_error', reason: 'Tdarr fora' })])
  })

  it('sonarr down and an unreadable record make the subtitle group unavailable', async () => {
    const importedFiles = new FakeImportedFilesGateway()
    importedFiles.failures.set('listFilesSince', 'Sonarr fora')
    await boot({ handledImports: new InMemoryHandledImports([kept]), importedFiles })
    expect(groupOf(await read(), 'nothing_to_translate')).toMatchObject({ state: 'unavailable', reason: 'Sonarr fora' })
    const handledImports = new InMemoryHandledImports()
    handledImports.readError = new Error('registro ilegível')
    await boot({ handledImports })
    expect(groupOf(await read(), 'nothing_to_translate')).toMatchObject({ state: 'unavailable', reason: 'registro ilegível' })
  })

  it('integrations that are off say which variable is missing, without an error in the log', async () => {
    await boot({ lingarr: null, qbittorrent: null, tdarr: null, importedFiles: null, blockedChapters: null })
    const report = await read()
    expect(report.groups.map(({ state, reason }) => [state, reason])).toEqual([
      ['unavailable', 'Sonarr não configurado (SONARR_URL ausente)'],
      ['unavailable', 'Lingarr não configurado (LINGARR_URL ausente)'],
      ['unavailable', 'qBittorrent não configurado (QBITTORRENT_URL ausente)'],
      ['unavailable', 'Tdarr não configurado (TDARR_URL ausente)'],
      ['unavailable', 'manager-mangas não configurado (VITE_MANGAS_API_URL ausente)'],
    ])
    expect(report.count).toBe(0)
    expect(app!.logLines).toEqual([])
  })

  it('an ignored pendency leaves the count, survives a deploy and comes back on undo', async () => {
    const qbittorrent = new FakeQbittorrentGateway({ torrents: [torrent('a'), torrent('b')] })
    await boot({ qbittorrent })
    const { key } = groupOf(await read(), 'stalled_torrent').items[0]
    expect((await setIgnored(key, true)).status).toBe(204)
    await boot({ qbittorrent })
    const report = await read()
    expect(report.count).toBe(1)
    expect(groupOf(report, 'stalled_torrent').items.map(({ title }) => title)).toEqual(['Torrent b'])
    expect(groupOf(report, 'stalled_torrent').ignored.map(({ title }) => title)).toEqual(['Torrent a'])
    expect((await setIgnored(key, false)).status).toBe(204)
    expect((await read()).count).toBe(2)
  })

  it('an ignored pendency that changes comes back by itself', async () => {
    await boot({ qbittorrent: new FakeQbittorrentGateway({ torrents: [torrent('a', 0.1)] }) })
    await setIgnored(groupOf(await read(), 'stalled_torrent').items[0].key, true)
    expect((await read()).count).toBe(0)
    await boot({ qbittorrent: new FakeQbittorrentGateway({ torrents: [torrent('a', 0.5)] }) })
    expect((await read()).count).toBe(1)
  })

  it('a corrupt ignored file still shows everything', async () => {
    writeFileSync(join(dataDir, 'pendencias-ignoradas.json'), '{"ke')
    await boot({ qbittorrent: new FakeQbittorrentGateway({ torrents: [torrent('a')] }) })
    expect((await read()).count).toBe(1)
  })

  it('rejects a bad body and reports a failed write', async () => {
    await boot({})
    for (const [key, ignored] of [[undefined, true], ['', true], [5, true], ['a', 'yes'], ['a'.repeat(5001), true]]) {
      const res = await setIgnored(key, ignored)
      expect(res.status).toBe(400)
      expect(res.body).toContain('esperado')
    }
    await boot({ ignoredPendencies: { read: async () => [], setIgnored: async () => Promise.reject(new Error('disco cheio')) } })
    expect(await setIgnored('a', true)).toEqual({ status: 500, body: JSON.stringify({ error: 'não foi possível salvar: disco cheio' }) })
  })
})
