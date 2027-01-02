// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { TranslatedEpisode } from './translatedEpisodes.js'
import { judgeTranslatedEpisode, type EpisodeOnDisk } from './translatedEpisodeVerdict.js'

const NOW = new Date('2027-01-02T12:00:00.000Z')
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString()
const marked: TranslatedEpisode = { seriesId: 7, episodeId: 30, title: 'x', replacedFileId: 900, markedAt: minutesAgo(600), request: null, withoutEnglish: null }
const disk: EpisodeOnDisk = { fileId: 901, isRead: true, pt: 'none', en: 'embedded', canSendFile: false, lastRequestId: 0 }
const asked = (kind: 'extract' | 'file', minutes: number): TranslatedEpisode => ({ ...marked, request: { fileId: 901, kind, at: minutesAgo(minutes), lastRequestId: 5 } })
const judge = (entry: TranslatedEpisode, overrides: Partial<EpisodeOnDisk> = {}) => judgeTranslatedEpisode(entry, { ...disk, ...overrides }, NOW)

describe('judgeTranslatedEpisode', () => {
  it('waits for the import, and the file that was there before does not count', () => {
    expect(judgeTranslatedEpisode(marked, null, NOW)).toEqual({ kind: 'not_imported' })
    expect(judge(marked, { fileId: 900, pt: 'none' })).toEqual({ kind: 'not_imported' })
  })

  it.each(['embedded', 'external'] as const)('is done with an %s pt subtitle', (pt) => {
    expect(judge(marked, { pt })).toEqual({ kind: 'done' })
  })

  it.each(['queued', 'translating'] as const)('waits while it is %s', (pt) => {
    expect(judge(marked, { pt })).toEqual({ kind: 'wait' })
  })

  it('asks for the extraction, or sends the file when there is one', () => {
    expect(judge(marked)).toEqual({ kind: 'ask', request: 'extract' })
    expect(judge(marked, { en: 'external', canSendFile: true })).toEqual({ kind: 'ask', request: 'file' })
    expect(judge(marked, { en: 'external' })).toEqual({ kind: 'ask', request: 'extract' })
  })

  it('a failure of the file that was replaced does not stop the request for the new one', () => {
    expect(judge(marked, { pt: 'failed' })).toEqual({ kind: 'ask', request: 'extract' })
  })

  it('asks once for each file, whatever became of the request', () => {
    for (const pt of ['none', 'failed'] as const) expect(judge(asked('extract', 300), { pt, lastRequestId: 6 })).toEqual({ kind: 'wait' })
    expect(judge(asked('file', 300), { en: 'external', canSendFile: true, lastRequestId: 5 })).toEqual({ kind: 'wait' })
    expect(judge(asked('extract', 300), { fileId: 902 })).toEqual({ kind: 'ask', request: 'extract' })
  })

  it('sends the extracted file when lingarr extracted it and created no request', () => {
    // Lingarr skips an episode that had a translation completed before.
    expect(judge(asked('extract', 30), { en: 'external', canSendFile: true, lastRequestId: 5 })).toEqual({ kind: 'ask', request: 'file' })
  })

  it('a track lingarr cannot extract counts as no English after one hour', () => {
    expect(judge(asked('extract', 59), { lastRequestId: 5 })).toEqual({ kind: 'wait' })
    expect(judge(asked('extract', 61), { lastRequestId: 5 })).toEqual({ kind: 'without_english', reason: 'O Lingarr não conseguiu extrair a legenda em inglês' })
  })

  it('a file without English needs another release, unless Sonarr has not read it', () => {
    expect(judge(marked, { en: 'none' })).toEqual({ kind: 'without_english', reason: 'O arquivo baixado não tem legenda em inglês' })
    expect(judge(marked, { en: 'none', isRead: false })).toEqual({ kind: 'wait' })
  })
})
