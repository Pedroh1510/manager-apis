// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { TranslationRequest } from '../lingarr/translationRequests.js'
import type { BlockedChapter } from '../mangas/blockedChaptersGateway.js'
import type { HandledImport } from '../nothingToTranslate/handledImports.js'
import type { RawTorrent } from '../qbittorrent/summarizeTorrents.js'
import { blockedChapterPendencies, failedTranslationPendencies, nothingToTranslatePendencies, stalledTorrentPendencies, transcodeErrorPendencies, translatedEpisodePendencies } from './pendencySources.js'

const NOW = new Date('2027-01-01T12:00:00.000Z')
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 60 * 60 * 1000)
const epochSeconds = (date: Date) => date.getTime() / 1000
const titles = (items: { title: string }[]) => items.map(({ title }) => title)

describe('nothingToTranslatePendencies', () => {
  const kept: HandledImport = {
    fileId: 900, seriesId: 217, episodeIds: [5], title: 'Chuhai Lips - S01E03', release: 'x', action: 'kept', reason: 'Nenhum outro lançamento aprovado',
    checkedAt: hoursAgo(30).toISOString(), attempts: 1, isFinal: true, grabId: null,
  }

  it('a kept file leads to its series', () => {
    const [item] = nothingToTranslatePendencies([kept], new Set([900]), NOW)
    expect(item).toMatchObject({ title: kept.title, detail: kept.reason, date: kept.checkedAt, href: '/sonarr/217', releaseSearch: { seriesId: 217, episodeId: 5 } })
  })

  it('leaves out what was replaced and a kept file that no longer lacks English', () => {
    const entries = [kept, { ...kept, fileId: 901, title: 'gone' }, { ...kept, fileId: 902, title: 'replaced', action: 'replaced' as const }]
    expect(titles(nothingToTranslatePendencies(entries, new Set([900, 902]), NOW))).toEqual([kept.title])
  })

  it('an unfinished replacement counts once the server has given up on it, file or no file', () => {
    const halfDone = { ...kept, action: 'half_done' as const }
    const entries = [{ ...halfDone, title: 'recent', checkedAt: hoursAgo(23).toISOString() }, { ...halfDone, title: 'stuck', checkedAt: hoursAgo(25).toISOString() }]
    expect(titles(nothingToTranslatePendencies(entries, new Set(), NOW))).toEqual(['stuck'])
  })

  it('another file for the same episode is another pendency', () => {
    const [before, after] = nothingToTranslatePendencies([kept, { ...kept, fileId: 950 }], new Set([900, 950]), NOW)
    expect(before.key).not.toBe(after.key)
  })
})

describe('translatedEpisodePendencies', () => {
  const marked = { seriesId: 7, episodeId: 30, title: 'Ryddel - S01E12', replacedFileId: null, markedAt: hoursAgo(5).toISOString(), request: null, withoutEnglish: null }
  const withoutEnglish = { fileId: 901, reason: 'O arquivo baixado não tem legenda em inglês', since: hoursAgo(1).toISOString() }

  it('only an episode whose file has no English is pending, with the search for another release', () => {
    expect(translatedEpisodePendencies([marked])).toEqual([])
    expect(translatedEpisodePendencies([{ ...marked, withoutEnglish }])).toEqual([
      { key: expect.any(String), title: marked.title, detail: withoutEnglish.reason, date: withoutEnglish.since, href: '/sonarr/7', releaseSearch: { seriesId: 7, episodeId: 30 } },
    ])
  })
})

describe('failedTranslationPendencies', () => {
  const failed: TranslationRequest = {
    id: 1, episodeId: 70, title: 'Primal - S01E07', targetLanguage: 'pt', status: 'failed', createdAt: '2026-12-29T10:00:00Z', updatedAt: '2026-12-29T10:02:00Z', completedAt: null, errorMessage: 'connection refused',
  }

  it('a failure leads to the failures tab', () => {
    expect(failedTranslationPendencies([failed])).toEqual([
      { key: expect.any(String), title: failed.title, detail: 'connection refused', date: failed.updatedAt, href: '/sonarr/traducoes?aba=falhas' },
    ])
  })

  it('only the newest request of an episode and language counts', () => {
    const again = { ...failed, id: 2 }
    expect(failedTranslationPendencies([failed, again])).toHaveLength(1)
    expect(failedTranslationPendencies([failed, { ...failed, id: 3, status: 'queued' }])).toEqual([])
    expect(failedTranslationPendencies([failed, { ...failed, id: 4, targetLanguage: 'es' }])).toHaveLength(2)
    expect(failedTranslationPendencies([again])[0].key).not.toBe(failedTranslationPendencies([failed])[0].key)
  })
})

describe('stalledTorrentPendencies', () => {
  const stalled: RawTorrent = {
    hash: 'a1', name: 'Show - 01', state: 'stalledDL', progress: 0.08, dlspeed: 0, eta: 8640000, category: 'tv-sonarr', added_on: epochSeconds(hoursAgo(72)), last_activity: epochSeconds(hoursAgo(25)),
  }

  it('a torrent without activity for more than 24h leads to the torrents screen', () => {
    expect(stalledTorrentPendencies([stalled], NOW)).toEqual([
      { key: expect.any(String), title: 'Show - 01', detail: '8% baixado', date: hoursAgo(25).toISOString(), href: '/torrents' },
    ])
  })

  it('the limit is 24h', () => {
    expect(stalledTorrentPendencies([{ ...stalled, last_activity: epochSeconds(hoursAgo(24)) }], NOW)).toEqual([])
    expect(stalledTorrentPendencies([{ ...stalled, last_activity: epochSeconds(hoursAgo(24)) - 1 }], NOW)).toHaveLength(1)
  })

  it('without any activity the clock starts when it was added', () => {
    const neverActive = { ...stalled, state: 'metaDL', progress: 0, last_activity: 0 }
    expect(stalledTorrentPendencies([neverActive], NOW)[0]).toMatchObject({ detail: 'Sem metadados', date: hoursAgo(72).toISOString() })
    expect(stalledTorrentPendencies([{ ...neverActive, added_on: epochSeconds(hoursAgo(2)) }], NOW)).toEqual([])
  })

  it('downloading, seeding, queued and paused ones do not count', () => {
    for (const state of ['downloading', 'stalledUP', 'queuedDL', 'stoppedDL']) expect(stalledTorrentPendencies([{ ...stalled, state }], NOW), state).toEqual([])
  })

  it('the key changes with the progress only', () => {
    const keyOf = (torrent: RawTorrent) => stalledTorrentPendencies([torrent], NOW)[0].key
    expect(keyOf({ ...stalled, last_activity: stalled.last_activity - 1 })).toBe(keyOf(stalled))
    expect(keyOf({ ...stalled, progress: 0.2 })).not.toBe(keyOf(stalled))
  })
})

describe('transcodeErrorPendencies', () => {
  it('shows the file name and changes key when it fails again', () => {
    const file = { file: '/tv/Show/S01E01.mkv', library: 'series', date: '2026-12-30T10:00:00.000Z' }
    const [item] = transcodeErrorPendencies([file])
    expect(item).toEqual({ key: expect.any(String), title: 'S01E01.mkv', detail: 'series', date: file.date, href: '/tdarr' })
    expect(transcodeErrorPendencies([{ ...file, date: '2026-12-31T10:00:00.000Z' }])[0].key).not.toBe(item.key)
    expect(transcodeErrorPendencies([{ ...file, date: null }])[0].date).toBeNull()
  })
})

describe('blockedChapterPendencies', () => {
  const blocked: BlockedChapter = {
    idBlockedChapter: 8, idMangaConnector: 3, idPlugin: 'tcb', idChapterPlugin: 'c-9', volume: '12.5000', reason: 'Páginas trocadas', createdAt: hoursAgo(24).toISOString(), idManga: 4, mangaTitle: 'Frieren',
  }

  it('a recent block leads to the manga', () => {
    expect(blockedChapterPendencies([blocked], NOW)).toEqual([
      { key: expect.any(String), title: 'Frieren - Capítulo 12.5', detail: 'tcb: Páginas trocadas', date: blocked.createdAt, href: '/mangas/4' },
    ])
    expect(blockedChapterPendencies([{ ...blocked, reason: null }], NOW)[0].detail).toBe('tcb')
  })

  it('only the last 7 days count, newest first', () => {
    const at = (hours: number) => ({ ...blocked, mangaTitle: String(hours), createdAt: hoursAgo(hours).toISOString() })
    expect(titles(blockedChapterPendencies([at(7 * 24 + 1), at(7 * 24), at(1)], NOW))).toEqual(['1 - Capítulo 12.5', '168 - Capítulo 12.5'])
  })

  it('a chapter blocked again is another pendency', () => {
    expect(blockedChapterPendencies([{ ...blocked, idBlockedChapter: 9 }], NOW)[0].key).not.toBe(blockedChapterPendencies([blocked], NOW)[0].key)
  })
})
