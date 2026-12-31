// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { SonarrGatewayError } from '../sonarr/sonarrGateway.js'
import type { ReleaseSummary } from '../sonarr/releases.js'
import { FakeImportedFilesGateway, type FakeImportedFilesData } from '../test/FakeImportedFilesGateway.js'
import { FakeSonarrGateway, type FakeSonarrData } from '../test/FakeSonarrGateway.js'
import { InMemoryHandledImports } from '../test/InMemoryHandledImports.js'
import type { RawHistoryRecord } from './importedFilesGateway.js'
import { NothingToTranslateCheck } from './nothingToTranslateCheck.js'

const HALF_HOUR_MS = 30 * 60 * 1000
const file = {
  id: 900, seriesId: 217, seriesTitle: 'Chuhai Lips', path: '/tv/Chuhai Lips/S01E03.mkv', release: 'OV', subtitles: [] as string[] | null,
  episodes: [{ id: 30, seasonNumber: 1, episodeNumber: 3 }], monitored: true, importedAt: '2026-12-31T09:00:00Z',
}
const grab: RawHistoryRecord = { id: 10, episodeId: 30, eventType: 'grabbed', sourceTitle: '[ToonsHub] OV', downloadId: 'HASH', data: { guid: 'g1' } }
const imported: RawHistoryRecord = { ...grab, id: 11, eventType: 'downloadFolderImported', data: { fileId: '900' } }
const release = (overrides: Partial<ReleaseSummary> = {}): ReleaseSummary => ({
  guid: 'g2', indexerId: 1, title: '[SubsPlease] 03', indexer: 'Nyaa', quality: 'q', size: 1, seeders: 1, leechers: 0, ageHours: 1, approved: true, rejections: [], infoHash: 'OTHER', ...overrides,
})
const EN_PROFILE = { id: 22, name: 'Any · EN + tradução' }
const REFUSED_BY_FILE = 'Existing file on disk has Custom Format score within Custom Format score increment: 11'
const REPLACED = ['recycleFile:900:[30]', 'markGrabFailed:10']

/** The clock the check reads; tests move it by hand. */
class FakeClock {
  constructor(public ms = Date.parse('2026-12-31T12:00:00Z')) {}
  readonly now = () => new Date(this.ms)
}

let clock: FakeClock
let store: InMemoryHandledImports
let logs: string[]

beforeEach(() => {
  clock = new FakeClock()
  store = new InMemoryHandledImports()
  logs = []
})

/** The Chuhai Lips case, a file without any subtitle and another release approved, unless overridden. */
function setUp(filesData: FakeImportedFilesData = {}, sonarrData: FakeSonarrData = {}) {
  const files = new FakeImportedFilesGateway({ files: [file], history: [imported, grab], ...filesData })
  const sonarr = new FakeSonarrGateway({
    qualityProfiles: [EN_PROFILE, { id: 21, name: 'Any · Legenda pt-BR' }], seriesProfiles: { 217: { title: 'Chuhai Lips', profileId: 22 } }, releases: [release()], ...sonarrData,
  })
  const check = () => new NothingToTranslateCheck({ sonarr, files, handled: store, logger: createJsonLogger((line) => logs.push(line)), now: clock.now })
  /** A new instance each time, as after a deploy: only the record remains. */
  const nextRound = async () => {
    await check().run()
    clock.ms += HALF_HOUR_MS
  }
  return { files, sonarr, nextRound }
}

const searches = (sonarr: FakeSonarrGateway) => sonarr.calls.filter((call) => call.startsWith('listReleases'))
const loggedWith = (msg: string) => logs.map((line) => JSON.parse(line) as Record<string, unknown>).filter((line) => line.msg === msg)

describe('NothingToTranslateCheck', () => {
  it('replaces a file without english when another release is approved', async () => {
    const { files, sonarr, nextRound } = setUp()
    await nextRound()
    expect(files.writes).toEqual(REPLACED)
    expect(searches(sonarr)).toEqual(['listReleases:{"episodeId":30}'])
    expect(store.entries).toEqual([{
      fileId: 900, seriesId: 217, episodeIds: [30], title: 'Chuhai Lips - S01E03', release: '[ToonsHub] OV', action: 'replaced',
      reason: 'Arquivo na Lixeira, lançamento bloqueado e nova busca pedida', checkedAt: '2026-12-31T12:00:00.000Z', attempts: 1, isFinal: true, grabId: 10,
    }])
    expect(loggedWith('nothing to translate handled')).toMatchObject([{ level: 'info', seriesId: 217, title: 'Chuhai Lips - S01E03', release: '[ToonsHub] OV', action: 'replaced' }])
    expect(loggedWith('nothing to translate round')).toMatchObject([{ series: 1, files: 1 }])
  })

  it('replaces the file when it is the only thing holding the other release back', async () => {
    const { files, nextRound } = setUp({}, { releases: [release({ approved: false, rejections: [REFUSED_BY_FILE] })] })
    await nextRound()
    expect(files.writes).toEqual(REPLACED)
  })

  it('leaves the search to Sonarr, and asks for one only when Sonarr would not search', async () => {
    const byItself = setUp()
    await byItself.nextRound()
    expect(byItself.sonarr.calls).not.toContain('searchEpisodes:[30]')

    store = new InMemoryHandledImports()
    const asked = setUp({ searchesAfterFailure: false })
    await asked.nextRound()
    expect(asked.sonarr.calls).toContain('searchEpisodes:[30]')
  })

  it.each([
    ['an embedded english track', { files: [{ ...file, subtitles: ['por', 'eng'] }] }],
    ['an english file beside it', { subtitlesBeside: ['S01E03.en.srt'] }],
  ])('%s: does nothing and records nothing', async (_name, data) => {
    const { files, sonarr, nextRound } = setUp(data)
    await nextRound()
    expect([files.writes, searches(sonarr), store.entries]).toEqual([[], [], []])
  })

  it('looks only at series in the translated mode and at files of the last 24 hours', async () => {
    const otherMode = setUp({}, { seriesProfiles: { 217: { title: 'Chuhai Lips', profileId: 21 } } })
    await otherMode.nextRound()
    expect(otherMode.files.reads).toEqual([])

    const old = setUp({ files: [{ ...file, importedAt: '2026-12-30T11:29:59Z' }] })
    await old.nextRound()
    expect([old.files.writes, store.entries]).toEqual([[], []])
  })

  const pack: RawHistoryRecord = { ...grab, id: 9, episodeId: 31 }
  it.each<[string, FakeImportedFilesData, FakeSonarrData, string]>([
    ['no other release', {}, { releases: [] }, 'Nenhum outro lançamento aprovado'],
    ['only the same release again', {}, { releases: [release({ guid: 'g1' })] }, 'Nenhum outro lançamento aprovado'],
    ['a release refused for another reason too', {}, { releases: [release({ approved: false, rejections: [REFUSED_BY_FILE, 'Release is blocklisted'] })] }, 'Nenhum outro lançamento aprovado'],
    ['a track without a language', { files: [{ ...file, subtitles: ['und'] }] }, {}, 'Tem legenda sem idioma definido'],
    ['a file beside it without a language', { subtitlesBeside: ['S01E03.srt'] }, {}, 'Tem legenda sem idioma definido'],
    ['no grab in the history', { history: [imported] }, {}, 'Sem registro do download no histórico do Sonarr'],
    ['a grab already failed', { history: [{ ...grab, id: 12, eventType: 'downloadFailed' }, imported, grab] }, {}, 'O download já foi marcado como falho'],
    ['a season pack', { history: [imported, grab, pack] }, {}, 'O download trouxe outros episódios além deste'],
    ['an unmonitored episode', { files: [{ ...file, monitored: false }] }, {}, 'Série ou episódio não monitorado: o Sonarr não baixaria outro'],
  ])('%s: keeps the file, says why and does not look again', async (_name, data, sonarrData, reason) => {
    const { files, sonarr, nextRound } = setUp(data, sonarrData)
    await nextRound()
    const searchesOfFirstRound = searches(sonarr).length
    await nextRound()
    expect(files.writes).toEqual([])
    expect(store.entries).toMatchObject([{ action: 'kept', reason, isFinal: true, attempts: 1 }])
    expect(searches(sonarr)).toHaveLength(searchesOfFirstRound)
    expect(loggedWith('nothing to translate handled')).toHaveLength(1)
  })

  it('without a recycle bin it keeps the file and does not even search', async () => {
    const { files, sonarr, nextRound } = setUp({ isRecycleBinOff: true })
    await nextRound()
    expect([files.writes, searches(sonarr)]).toEqual([[], []])
    expect(store.entries).toMatchObject([{ action: 'kept', reason: 'A Lixeira do Sonarr está desligada: o arquivo seria apagado de vez' }])
  })

  it('a file Sonarr has not read is looked at again, and forgotten once it shows english', async () => {
    const unread = { ...file, subtitles: null as string[] | null }
    const { files, nextRound } = setUp({ files: [unread] })
    await nextRound()
    expect(store.entries).toMatchObject([{ action: 'kept', reason: 'O Sonarr ainda não leu as legendas do arquivo', isFinal: false }])
    unread.subtitles = ['eng']
    await nextRound()
    expect([files.writes, store.entries]).toEqual([[], []])
  })

  it('a failed search keeps the file and is tried three times at most', async () => {
    const { files, sonarr, nextRound } = setUp()
    sonarr.releasesError = new SonarrGatewayError('Sonarr indisponível: timeout')
    for (let round = 0; round < 5; round += 1) await nextRound()
    expect(searches(sonarr)).toHaveLength(3)
    expect(files.writes).toEqual([])
    expect(store.entries).toMatchObject([{ action: 'kept', reason: 'Falha ao consultar o Sonarr: Sonarr indisponível: timeout', attempts: 3 }])
  })

  it('a file that left during the search is not touched', async () => {
    const { files, sonarr, nextRound } = setUp()
    sonarr.onListReleases = () => files.recycleFile(900, [30])
    await nextRound()
    expect(files.writes).toEqual(['recycleFile:900:[30]'])
    expect(store.entries).toEqual([])
  })

  it('does not act twice on an episode, even when the new file has no english either', async () => {
    const second = { ...file, id: 901, path: '/tv/Chuhai Lips/S01E03 v2.mkv', importedAt: '2026-12-31T12:20:00Z' }
    const files = [file]
    const { files: gateway, sonarr, nextRound } = setUp({ files })
    await nextRound()
    files.push(second)
    await nextRound()
    expect(gateway.writes).toEqual(REPLACED)
    expect(searches(sonarr)).toHaveLength(1)
    expect(store.entries).toMatchObject([{ fileId: 901, action: 'kept', reason: 'O episódio já foi trocado uma vez' }, { fileId: 900, action: 'replaced' }])
  })

  it('does nothing when the record cannot be written or read', async () => {
    const { files, nextRound } = setUp()
    store.saveError = new Error('EROFS')
    await nextRound()
    store.saveError = null
    store.readError = new Error('ilegível')
    await nextRound()
    expect(files.writes).toEqual([])
    expect(loggedWith('nothing to translate round failed')).toMatchObject([{ reason: 'EROFS' }, { reason: 'ilegível' }])
  })

  it('a failed deletion never marks the download, and is tried again', async () => {
    const { files, nextRound } = setUp()
    files.failures.set('recycleFile', 'HTTP 500')
    await nextRound()
    expect(files.writes).toEqual([])
    expect(store.entries).toMatchObject([{ action: 'half_done', isFinal: false }])
    files.failures.clear()
    await nextRound()
    expect(files.writes).toEqual(REPLACED)
    expect(store.entries).toMatchObject([{ action: 'replaced', attempts: 2 }])
  })

  it('a deletion that keeps failing ends as a kept file', async () => {
    const { files, nextRound } = setUp()
    files.failures.set('recycleFile', 'HTTP 500')
    for (let round = 0; round < 5; round += 1) await nextRound()
    expect(files.writes).toEqual([])
    expect(store.entries).toMatchObject([{ action: 'kept', reason: 'O arquivo não foi para a Lixeira: HTTP 500', attempts: 3 }])
  })

  it('finishes in the next round when only the mark failed', async () => {
    const { files, sonarr, nextRound } = setUp({ searchesAfterFailure: false })
    files.failures.set('markGrabFailed', 'HTTP 503')
    await nextRound()
    expect(files.writes).toEqual(['recycleFile:900:[30]'])
    expect(store.entries).toMatchObject([{ action: 'half_done', reason: 'Arquivo na Lixeira, mas o lançamento não foi bloqueado: HTTP 503' }])
    expect(sonarr.calls).not.toContain('searchEpisodes:[30]')
    files.failures.clear()
    await nextRound()
    await nextRound()
    expect(files.writes).toEqual(REPLACED)
    expect(sonarr.calls.filter((call) => call === 'searchEpisodes:[30]')).toHaveLength(1)
    expect(store.entries).toMatchObject([{ action: 'replaced' }])
  })

  it('does not mark twice when the mark got through but its answer was lost', async () => {
    const { files, nextRound } = setUp()
    files.failures.set('searchesAfterFailure', 'timeout')
    await nextRound()
    files.failures.clear()
    await nextRound()
    expect(files.writes).toEqual(REPLACED)
    expect(store.entries).toMatchObject([{ action: 'replaced' }])
  })

  it('gives up finishing after a day', async () => {
    const { files, nextRound } = setUp()
    files.failures.set('markGrabFailed', 'HTTP 404')
    await nextRound()
    clock.ms += 24 * 2 * HALF_HOUR_MS
    files.failures.clear()
    await nextRound()
    expect(files.writes).toEqual(['recycleFile:900:[30]'])
    expect(store.entries).toMatchObject([{ action: 'half_done' }])
  })

  it('one series that fails does not stop the others', async () => {
    const seriesProfiles = { 216: { title: 'Other', profileId: 22 }, 217: { title: 'Chuhai Lips', profileId: 22 } }
    const { files, nextRound } = setUp({}, { seriesProfiles })
    files.failSeries = 216
    await nextRound()
    expect(files.writes).toEqual(REPLACED)
    expect(loggedWith('nothing to translate series failed')).toMatchObject([{ seriesId: 216 }])
  })

  it('forgets a record after 30 days', async () => {
    const { nextRound } = setUp({}, { releases: [] })
    await nextRound()
    clock.ms += 31 * 48 * HALF_HOUR_MS
    await nextRound()
    expect(store.entries).toEqual([])
  })
})
