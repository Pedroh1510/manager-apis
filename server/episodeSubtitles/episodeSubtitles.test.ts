// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { SeriesFile } from '../extractedSubtitles/seriesFilesGateway.js'
import type { TranslationRequest, TranslationStatus } from '../lingarr/translationRequests.js'
import { buildEpisodeSubtitles, summarizeSubtitles, type SubtitleSources } from './episodeSubtitles.js'

const STEM = '/tv/Show/S01E01'
const file = (overrides: Partial<SeriesFile> = {}): SeriesFile => ({ id: 900, path: `${STEM}.mkv`, size: 5, subtitles: ['eng'], episode: 'S01E01', episodeIds: [30], ...overrides })
const request = (status: TranslationStatus, overrides: Partial<TranslationRequest> = {}): TranslationRequest => ({
  id: 1, episodeId: 70, title: 'Show - S01E01', targetLanguage: 'pt', status, createdAt: '', updatedAt: '', completedAt: null, errorMessage: null, ...overrides,
})
const sources = (overrides: Partial<SubtitleSources> = {}): SubtitleSources => ({
  files: [file()], paths: [], translations: { requests: [], episodeIds: new Map([[30, 70], [31, 71]]) }, isTranslatedMode: true, ...overrides,
})
const withRequests = (...requests: TranslationRequest[]) => sources({ translations: { requests, episodeIds: new Map([[30, 70], [31, 71]]) } })
const first = (input: SubtitleSources) => buildEpisodeSubtitles(input)[0]

describe('pt state', () => {
  const everything = [request('translating'), request('queued', { id: 2 }), request('failed', { id: 3 })]

  it('takes the best state: embedded, external, translating, queued, failed, none', () => {
    const external = { paths: [`${STEM}.pt.srt`] }
    expect(first({ ...withRequests(...everything), ...external, files: [file({ subtitles: ['eng', 'por'] })] }).pt).toBe('embedded')
    expect(first({ ...withRequests(...everything), ...external }).pt).toBe('external')
    expect(first(withRequests(...everything)).pt).toBe('translating')
    expect(first(withRequests(...everything.slice(1))).pt).toBe('queued')
    expect(first(withRequests(...everything.slice(2))).pt).toBe('failed')
    expect(first(withRequests()).pt).toBe('none')
  })

  it('forgets a failure once a newer request exists', () => {
    expect(first(withRequests(request('failed'), request('cancelled', { id: 2 }))).pt).toBe('none')
  })

  it('a finished translation whose file is gone is not a subtitle', () => {
    expect(first(withRequests(request('completed'))).pt).toBe('none')
  })

  it('ignores the requests of other episodes and other target languages', () => {
    expect(first(withRequests(request('queued', { episodeId: 71 }), request('queued', { id: 2, targetLanguage: 'es' }))).pt).toBe('none')
    expect(first(withRequests(request('queued', { targetLanguage: 'pt-BR' }))).pt).toBe('queued')
  })

  it('both episodes of a double file share its request', () => {
    const states = buildEpisodeSubtitles({ ...withRequests(request('queued')), files: [file({ episodeIds: [30, 31] })] })
    expect(states.map(({ episodeId, pt }) => [episodeId, pt])).toEqual([[30, 'queued'], [31, 'queued']])
  })
})

describe('en state and the other languages', () => {
  it('takes embedded before external before none', () => {
    const paths = [`${STEM}.en.srt`]
    expect(first(sources({ paths })).en).toBe('embedded')
    expect(first(sources({ paths, files: [file({ subtitles: ['por'] })] })).en).toBe('external')
    expect(first(sources({ files: [file({ subtitles: null })] })).en).toBe('none')
  })

  it('lists each other language once', () => {
    expect(first(sources({ files: [file({ subtitles: ['eng', 'por', 'chi', 'spa', 'spa'] })], paths: [`${STEM}.zh.srt`, `${STEM}.fr.srt`] })).others).toEqual(['zh', 'es', 'fr'])
  })
})

describe('canTranslate', () => {
  it('needs pt missing or failed, english and the translated mode', () => {
    expect(first(sources()).canTranslate).toBe(true)
    expect(first(withRequests(request('failed'))).canTranslate).toBe(true)
    expect(first(sources({ paths: [`${STEM}.en.srt`], files: [file({ subtitles: [] })] })).canTranslate).toBe(true)
  })

  it.each([
    ['pt embedded', { files: [file({ subtitles: ['eng', 'por'] })] }],
    ['pt external', { paths: [`${STEM}.pt.srt`] }],
    ['queued', { translations: { requests: [request('queued')], episodeIds: new Map([[30, 70]]) } }],
    ['translating', { translations: { requests: [request('translating')], episodeIds: new Map([[30, 70]]) } }],
    ['no english', { files: [file({ subtitles: ['chi'] })] }],
    ['another language mode', { isTranslatedMode: false }],
    ['lingarr not read', { translations: null }],
    ['the folder not read', { paths: null }],
  ])('is false with %s', (_case, overrides) => {
    expect(first(sources(overrides)).canTranslate).toBe(false)
  })
})

describe('summarizeSubtitles', () => {
  const states = buildEpisodeSubtitles(sources({
    files: [
      file({ subtitles: ['por'] }),
      file({ path: '/tv/Show/S01E02.mkv', episodeIds: [31], subtitles: ['chi'] }),
      file({ path: '/tv/Show/S01E03.mkv', episodeIds: [32], subtitles: ['eng'] }),
      file({ path: '/tv/Show/S01E04.mkv', episodeIds: [33], subtitles: ['eng'] }),
    ],
    paths: ['/tv/Show/S01E04.pt.srt'],
  }))

  it('counts pt and the episodes with neither pt nor english', () => {
    expect(summarizeSubtitles(states, true)).toEqual({ withPortuguese: 2, total: 4, nothingToTranslate: 1 })
  })

  it('has nothing to translate only in the translated mode', () => {
    expect(summarizeSubtitles(states, false)).toEqual({ withPortuguese: 2, total: 4, nothingToTranslate: null })
  })
})
