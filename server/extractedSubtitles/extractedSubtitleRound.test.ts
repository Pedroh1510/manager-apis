// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { SonarrGatewayError } from '../sonarr/sonarrGateway.js'
import { FakeSeriesFilesGateway } from '../test/FakeSeriesFilesGateway.js'
import { FakeSonarrGateway } from '../test/FakeSonarrGateway.js'
import { FakeSubtitleFiles } from '../test/FakeSubtitleFiles.js'
import { cleanExtractedSubtitles } from './extractedSubtitleRound.js'
import type { SeriesFiles } from './seriesFilesGateway.js'

const EN_PROFILE = 22
const PT_PROFILE = 21
const E05 = '/tv/Monster Eater/Season 1/S01E05'
const E06 = '/tv/Monster Eater/Season 1/S01E06'
const PRIMAL = '/tv/Primal/Season 1/S01E01'

const videoFile = (stem: string, subtitles: string[] | null) => ({ id: 900, path: `${stem}.mkv`, size: 5, subtitles, episode: stem.slice(-6), episodeIds: [1] })
const monster = (subtitles: string[] | null = ['eng', 'chi', 'tha']): SeriesFiles => ({
  id: 217, title: 'Monster Eater', path: '/tv/Monster Eater', files: [videoFile(E05, subtitles), videoFile(E06, subtitles)],
})
const primal: SeriesFiles = { id: 300, title: 'Primal', path: '/tv/Primal', files: [videoFile(PRIMAL, ['eng', 'tha'])] }
const DISK = [`${E05}.mkv`, `${E05}.en.srt`, `${E05}.pt.srt`, `${E05}.pt-BR.srt`, `${E05}.zh-hans.srt`, `${E05}.th.srt`, `${E05}.fr.srt`, `${E06}.mkv`, `${E06}.th.srt`, `${PRIMAL}.mkv`, `${PRIMAL}.th.srt`]

let logs: string[]
beforeEach(() => {
  logs = []
})

function setUp({ series = [monster()], profileOfPrimal = PT_PROFILE } = {}) {
  const sonarr = new FakeSonarrGateway({
    qualityProfiles: [{ id: EN_PROFILE, name: 'Any · EN + tradução' }, { id: PT_PROFILE, name: 'Any · Legenda pt-BR' }],
    seriesProfiles: { 217: { title: 'Monster Eater', profileId: EN_PROFILE }, 300: { title: 'Primal', profileId: profileOfPrimal } },
  })
  const files = new FakeSubtitleFiles(DISK)
  const library = new FakeSeriesFilesGateway([...series, primal])
  const run = () => cleanExtractedSubtitles({ sonarr, library, files, logger: createJsonLogger((line) => logs.push(line)) })
  return { sonarr, files, library, run }
}

const loggedWith = (msg: string) => logs.map((line) => JSON.parse(line) as Record<string, unknown>).filter((line) => line.msg === msg)

describe('cleanExtractedSubtitles', () => {
  it('deletes only the copies of embedded tracks, keeping en, pt and what is not embedded', async () => {
    const { files, run } = setUp()
    await run()
    expect(files.removed).toEqual([`${E05}.zh-hans.srt`, `${E05}.th.srt`, `${E06}.th.srt`])
    expect(loggedWith('extracted subtitle deleted')).toMatchObject([
      { level: 'info', path: `${E05}.zh-hans.srt`, language: 'zh', series: 'Monster Eater', episode: 'S01E05' },
      { path: `${E05}.th.srt`, language: 'th', series: 'Monster Eater', episode: 'S01E05' },
      { path: `${E06}.th.srt`, language: 'th', series: 'Monster Eater', episode: 'S01E06' },
    ])
    expect(loggedWith('extracted subtitles round')).toMatchObject([{ series: 1, deleted: 3, failed: 0 }])
  })

  it.each([['no media info', null], ['no embedded track', []]])('%s: deletes nothing', async (_name, subtitles) => {
    const { files, run } = setUp({ series: [monster(subtitles)] })
    await run()
    expect(files.removed).toEqual([])
  })

  it('does not even read a series outside the english mode', async () => {
    const { files, library, run } = setUp()
    await run()
    expect(library.reads).toEqual([217])
    expect(files.removed).not.toContain(`${PRIMAL}.th.srt`)
  })

  it('a file that cannot be deleted is logged and does not stop the round', async () => {
    const { files, run } = setUp()
    files.failures.set(`${E05}.zh-hans.srt`, 'EACCES')
    await run()
    expect(files.removed).toEqual([`${E05}.th.srt`, `${E06}.th.srt`])
    expect(loggedWith('extracted subtitle not deleted')).toMatchObject([{ level: 'error', path: `${E05}.zh-hans.srt`, language: 'zh', series: 'Monster Eater', episode: 'S01E05', reason: 'EACCES' }])
    expect(loggedWith('extracted subtitles round')).toMatchObject([{ deleted: 2, failed: 1 }])
  })

  it('a folder that is refused is logged and the next episode is still cleaned', async () => {
    const { files, run } = setUp()
    files.failures.set(`${E05}.mkv`, 'fora da pasta da série')
    await run()
    expect(files.removed).toEqual([`${E06}.th.srt`])
    expect(loggedWith('extracted subtitles not checked')).toMatchObject([{ level: 'error', path: `${E05}.mkv`, series: 'Monster Eater', episode: 'S01E05', reason: 'fora da pasta da série' }])
  })

  it('a series that fails does not stop the others', async () => {
    const { files, library, run } = setUp({ profileOfPrimal: EN_PROFILE })
    library.failSeries = 217
    await run()
    expect(files.removed).toEqual([`${PRIMAL}.th.srt`])
    expect(loggedWith('extracted subtitles series failed')).toMatchObject([{ seriesId: 217, reason: 'série 217 falhou' }])
  })

  it('does nothing but log when the series folder is not usable', async () => {
    const { files, library, run } = setUp()
    files.notReady = 'SONARR_SERIES_DIR inválida'
    await run()
    expect([library.reads, files.removed]).toEqual([[], []])
    expect(loggedWith('extracted subtitles round failed')).toMatchObject([{ level: 'error', reason: 'SONARR_SERIES_DIR inválida' }])
  })

  it('never rejects when Sonarr is down', async () => {
    const { sonarr, run } = setUp()
    sonarr.listSeriesProfiles = async () => {
      throw new SonarrGatewayError('Sonarr indisponível')
    }
    await run()
    expect(loggedWith('extracted subtitles round failed')).toMatchObject([{ reason: 'Sonarr indisponível' }])
  })
})
