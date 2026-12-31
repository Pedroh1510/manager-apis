// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { TranslationRequest } from '../lingarr/translationRequests.js'
import { MAX_COMPLETED_ITEMS, buildTranslationQueue, currentFailures, seriesTranslationStates } from './translationQueue.js'

const NOW = new Date('2026-12-31T12:00:00Z')
const NO_LINES = new Map<number, number>()

function request(overrides: Partial<TranslationRequest>): TranslationRequest {
  return {
    id: 1, episodeId: 70, title: 'Primal - S01E07 - Plague', targetLanguage: 'pt-BR', status: 'completed',
    createdAt: '2026-12-29T10:00:00Z', updatedAt: '2026-12-29T10:02:00Z', completedAt: null, errorMessage: null, ...overrides,
  }
}

const ids = (items: { id: number }[]) => items.map(({ id }) => id)

describe('currentFailures', () => {
  it('keeps only failures without a newer request for the same episode and language', () => {
    const requests = [
      request({ id: 1, status: 'failed' }),
      request({ id: 2, status: 'failed' }),
      request({ id: 3, status: 'failed', targetLanguage: 'es' }),
      request({ id: 4, status: 'failed', episodeId: 71 }),
      request({ id: 5, status: 'completed', episodeId: 71 }),
      request({ id: 6, status: 'completed', episodeId: 72 }),
      request({ id: 7, status: 'failed', episodeId: 72 }),
    ]
    expect(ids(currentFailures(requests))).toEqual([2, 3, 7])
  })

  it('tells requests without an episode apart by their title', () => {
    const requests = [request({ id: 1, status: 'failed', episodeId: null, title: 'Dune' }), request({ id: 2, status: 'completed', episodeId: null, title: 'Arrival' })]
    expect(ids(currentFailures(requests))).toEqual([1])
  })
})

describe('buildTranslationQueue', () => {
  it('splits the requests by state, the next in line first', () => {
    const requests = [
      request({ id: 9, status: 'queued', episodeId: 79 }), request({ id: 8, status: 'queued', episodeId: 78 }),
      request({ id: 7, status: 'translating', episodeId: 77 }), request({ id: 6, status: 'cancelled', episodeId: 76 }),
      request({ id: 5, status: 'failed', episodeId: 75, errorMessage: 'connection refused' }), request({ id: 4, status: 'completed', episodeId: 74 }),
    ]
    const queue = buildTranslationQueue(requests, new Map([[77, 1]]), new Map([[7, 42]]), NOW)
    expect(ids(queue.queued)).toEqual([8, 9])
    expect(queue.translating).toEqual([{ id: 7, title: 'Primal - S01E07 - Plague', seriesId: 1, startedAt: '2026-12-29T10:02:00Z', translatedLines: 42 }])
    expect(queue.failed).toEqual([{ id: 5, title: 'Primal - S01E07 - Plague', seriesId: null, failedAt: '2026-12-29T10:02:00Z', reason: 'connection refused' }])
    expect(ids(queue.completed)).toEqual([4])
  })

  it('counts the completed ones of the last 7 days only', () => {
    const requests = [
      request({ id: 3, completedAt: '2026-12-24T12:00:00Z' }),
      request({ id: 2, completedAt: '2026-12-24T11:59:59Z' }),
      // Without completedAt the last change is when it ended.
      request({ id: 1, updatedAt: '2026-12-30T00:00:00Z' }),
    ]
    const queue = buildTranslationQueue(requests, new Map(), NO_LINES, NOW)
    expect(queue.completedLastWeek).toBe(2)
    expect(ids(queue.completed)).toEqual([1, 3, 2])
  })

  it('sends only the newest completed ones, with the total', () => {
    const requests = Array.from({ length: MAX_COMPLETED_ITEMS + 5 }, (_, index) => request({ id: index + 1, episodeId: index, completedAt: '2026-12-30T00:00:00Z' }))
    const queue = buildTranslationQueue(requests, new Map(), NO_LINES, NOW)
    expect(queue.completed).toHaveLength(MAX_COMPLETED_ITEMS)
    expect(queue.completed[0].id).toBe(MAX_COMPLETED_ITEMS + 5)
    expect(queue.completedTotal).toBe(MAX_COMPLETED_ITEMS + 5)
  })
})

describe('seriesTranslationStates', () => {
  const SERIES_OF = new Map([[70, 1], [71, 1], [80, 2], [90, 3], [95, 4]])

  it('is translating with any episode queued or running, translated when the last one completed', () => {
    const requests = [
      request({ id: 1, episodeId: 70, status: 'queued' }), request({ id: 2, episodeId: 71, status: 'completed' }),
      request({ id: 3, episodeId: 80, status: 'failed' }), request({ id: 4, episodeId: 80, status: 'completed' }),
      request({ id: 5, episodeId: 90, status: 'completed' }), request({ id: 6, episodeId: 90, status: 'failed' }),
    ]
    expect(seriesTranslationStates(requests, SERIES_OF, new Set([1, 2, 3, 4]))).toEqual([{ seriesId: 1, state: 'translating' }, { seriesId: 2, state: 'translated' }])
  })

  it('leaves out series in another language mode and unknown episodes', () => {
    const requests = [request({ id: 1, episodeId: 70 }), request({ id: 2, episodeId: 999 }), request({ id: 3, episodeId: null })]
    expect(seriesTranslationStates(requests, SERIES_OF, new Set([2]))).toEqual([])
  })
})
