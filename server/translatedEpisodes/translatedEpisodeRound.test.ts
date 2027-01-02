// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { TranslationRequest } from '../lingarr/translationRequests.js'
import { createJsonLogger } from '../logger.js'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import { FakeSeriesFilesGateway } from '../test/FakeSeriesFilesGateway.js'
import { FakeSeriesFolder } from '../test/FakeSeriesFolder.js'
import { FakeSonarrGateway } from '../test/FakeSonarrGateway.js'
import { InMemoryTranslatedEpisodes } from '../test/InMemoryTranslatedEpisodes.js'
import type { TranslatedEpisode } from './translatedEpisodes.js'
import { translateMarkedEpisodes } from './translatedEpisodeRound.js'

const ROOT = '/tv/Ryddel'
const VIDEO = `${ROOT}/S01E12.mkv`
const NOW = new Date('2027-01-02T12:00:00.000Z')
const marked: TranslatedEpisode = { seriesId: 7, episodeId: 30, title: 'Ryddel - S01E12', replacedFileId: null, markedAt: '2027-01-02T10:00:00.000Z', request: null, withoutEnglish: null }
const queued: TranslationRequest = { id: 4, episodeId: 70, title: 'x', targetLanguage: 'pt', status: 'queued', createdAt: '', updatedAt: '', completedAt: null, errorMessage: null }

interface World {
  entries?: TranslatedEpisode[]
  subtitles?: string[] | null
  disk?: string[]
  translations?: TranslationRequest[]
  /** What Lingarr has as the file of the episode; null while it does not have the episode. */
  lingarrFileName?: string | null
  actionError?: Error
  lingarrDown?: string
}

function setUp({ entries = [marked], subtitles = ['eng'], disk = [], translations = [], lingarrFileName = 'S01E12', actionError, lingarrDown }: World = {}) {
  const episodes = new InMemoryTranslatedEpisodes(entries)
  const sonarr = new FakeSonarrGateway({ seriesProfiles: { 7: { title: 'Ryddel', profileId: 21 } }, qualityProfiles: [{ id: 21, name: 'Any · Legenda pt-BR' }] })
  const library = new FakeSeriesFilesGateway([{ id: 7, title: 'Ryddel', path: ROOT, files: [{ id: 901, path: VIDEO, size: 5, subtitles, episode: 'S01E12', episodeIds: [30] }] }])
  const lingarr = new FakeLingarrGateway({
    translated: { 7: false }, translations, actionError, failWith: lingarrDown,
    ...(lingarrFileName !== null && { seriesEpisodes: { 7: { 30: 70 } }, fileNames: { 30: lingarrFileName } }),
  })
  const folder = new FakeSeriesFolder([VIDEO, ...disk])
  const lines: string[] = []
  const run = () => translateMarkedEpisodes({ episodes, sonarr, library, folder, lingarr, logger: createJsonLogger((line) => lines.push(line)), now: () => NOW })
  return { episodes, sonarr, library, lingarr, folder, lines, run }
}

describe('translateMarkedEpisodes', () => {
  it('asks lingarr once for the file, without marking the series', async () => {
    const { run, lingarr, episodes } = setUp()
    await run()
    await run()
    expect(lingarr.actions).toEqual(['extract:7:30'])
    expect(lingarr.writes).toEqual([])
    expect(episodes.entries).toEqual([{ ...marked, request: { fileId: 901, kind: 'extract', at: NOW.toISOString(), lastRequestId: 0 } }])
  })

  it('sends the English file when it is beside the video', async () => {
    const { run, lingarr } = setUp({ disk: [`${ROOT}/S01E12.en.srt`] })
    await run()
    expect(lingarr.actions).toEqual([`file:70:${ROOT}/S01E12.en.srt`])
  })

  it('takes the mark off once there is a pt subtitle', async () => {
    const { run, lingarr, episodes } = setUp({ disk: [`${ROOT}/S01E12.pt.srt`] })
    await run()
    expect([episodes.entries, lingarr.actions]).toEqual([[], []])
  })

  it('leaves alone what lingarr is already translating', async () => {
    const { run, lingarr, episodes } = setUp({ translations: [queued] })
    await run()
    expect([episodes.entries, lingarr.actions]).toEqual([[marked], []])
  })

  it('waits while the file is the one from before', async () => {
    const before = { ...marked, replacedFileId: 901 }
    const { run, lingarr, episodes } = setUp({ entries: [before] })
    await run()
    expect([episodes.entries, lingarr.actions]).toEqual([[before], []])
  })

  it('records a file without English and keeps the mark', async () => {
    const { run, lingarr, episodes } = setUp({ subtitles: [] })
    await run()
    await run()
    expect(lingarr.actions).toEqual([])
    expect(episodes.entries).toEqual([{ ...marked, withoutEnglish: { fileId: 901, reason: 'O arquivo baixado não tem legenda em inglês', since: NOW.toISOString() } }])
  })

  it('forgets the lack of English once that file is gone', async () => {
    const entry = { ...marked, episodeId: 31, withoutEnglish: { fileId: 800, reason: 'r', since: marked.markedAt } }
    const { run, episodes } = setUp({ entries: [entry] })
    await run()
    expect(episodes.entries).toEqual([{ ...entry, withoutEnglish: null }])
  })

  it('a replaced file makes lingarr copy the library first, since it would look for the old one', async () => {
    const { run, lingarr, episodes } = setUp({ lingarrFileName: 'S01E12 SDTV' })
    await run()
    expect([lingarr.syncs, lingarr.actions, episodes.entries]).toEqual([1, [], [marked]])
  })

  it('an episode lingarr does not have is asked for anyway, since the request makes it copy the series', async () => {
    const { run, lingarr } = setUp({ lingarrFileName: null })
    await run()
    expect([lingarr.syncs, lingarr.actions]).toEqual([0, ['extract:7:30']])
  })

  it('a refused request is tried again in the next round', async () => {
    const { run, episodes, lines } = setUp({ actionError: new Error('HTTP 500') })
    await run()
    expect(episodes.entries).toEqual([marked])
    expect(lines.join()).toContain('HTTP 500')
  })

  it('does nothing when the request cannot be recorded', async () => {
    const { run, lingarr, episodes } = setUp()
    episodes.writeError = new Error('disco cheio')
    await run()
    expect(lingarr.actions).toEqual([])
  })

  it.each([['lingarr', { lingarrDown: 'timeout' }, null], ['the folder', {}, 'ENOENT']])('decides nothing with %s unread', async (_case, world, folderError) => {
    const { run, lingarr, folder, episodes, lines } = setUp({ subtitles: [], ...world })
    folder.failWith = folderError
    await run()
    expect([episodes.entries, lingarr.actions]).toEqual([[marked], []])
    expect(lines.join()).toContain('translated episodes not checked')
  })

  it('forgets a series that left Sonarr, and a failing series does not stop the others', async () => {
    const { run, episodes, library, sonarr, lingarr } = setUp({ entries: [{ ...marked, seriesId: 99, episodeId: 1 }, marked] })
    await run()
    expect(episodes.entries.map(({ seriesId }) => seriesId)).toEqual([7])
    expect(lingarr.actions).toEqual(['extract:7:30'])
    library.failSeries = 7
    await expect(run()).resolves.toBeUndefined()
    expect(sonarr.calls).toContain('readSeriesProfile:99')
    expect(episodes.entries).toHaveLength(1)
  })

  it('asks nothing of any service with an empty list, and never rejects', async () => {
    const { run, sonarr, episodes, lines } = setUp({ entries: [] })
    await run()
    expect(sonarr.calls).toEqual([])
    episodes.readError = new Error('ilegível')
    await expect(run()).resolves.toBeUndefined()
    expect(lines.join()).toContain('ilegível')
  })
})
