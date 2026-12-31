// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { RawQueueRecord } from './manualImport.js'
import { toDownloadState, toEpisodeDownloads } from './seriesQueue.js'

function record(overrides: Partial<RawQueueRecord>): RawQueueRecord {
  return { title: 'rel', episodeId: 11, size: 1000, sizeleft: 1000, status: 'downloading', trackedDownloadState: 'downloading', ...overrides }
}

describe('toDownloadState', () => {
  it.each([
    ['downloading', 'downloading', 'downloading'],
    // A stalled torrent
    ['warning', 'downloading', 'downloading'],
    ['queued', 'downloading', 'queued'],
    ['paused', 'downloading', 'queued'],
    // Pending releases never reached the download client, so they have no tracked state.
    ['delay', undefined, 'queued'],
    ['downloadClientUnavailable', undefined, 'queued'],
    ['completed', 'downloading', 'importing'],
    ['completed', 'importPending', 'importing'],
    ['completed', 'importing', 'importing'],
    ['completed', 'importBlocked', 'importing'],
    ['warning', 'importPending', 'importing'],
    ['completed', 'imported', null],
    ['failed', 'downloading', null],
    ['completed', 'failedPending', null],
    ['completed', 'failed', null],
    ['completed', 'ignored', null],
  ])('status %s with tracked state %s is %s', (status, trackedDownloadState, expected) => {
    expect(toDownloadState(record({ status, trackedDownloadState }))).toBe(expected)
  })
})

describe('toEpisodeDownloads', () => {
  it('gives the downloaded share as a whole percentage, never rounded up', () => {
    const records = [record({ episodeId: 1, sizeleft: 377 }), record({ episodeId: 2, sizeleft: 1 }), record({ episodeId: 3, size: 0, sizeleft: 0 })]
    expect(toEpisodeDownloads(records)).toEqual([
      { episodeId: 1, state: 'downloading', progress: 62 },
      { episodeId: 2, state: 'downloading', progress: 99 },
      { episodeId: 3, state: 'downloading', progress: 0 },
    ])
  })

  it('leaves out failed downloads and records without an episode', () => {
    expect(toEpisodeDownloads([record({ status: 'failed' }), record({ episodeId: undefined })])).toEqual([])
  })

  it('keeps the most advanced download of an episode queued twice', () => {
    const queued = record({ status: 'queued' })
    const slow = record({ sizeleft: 900 })
    const fast = record({ sizeleft: 200 })
    const importing = record({ status: 'completed', trackedDownloadState: 'importing', sizeleft: 0 })
    expect(toEpisodeDownloads([queued, fast, slow])).toEqual([{ episodeId: 11, state: 'downloading', progress: 80 }])
    expect(toEpisodeDownloads([importing, fast])).toEqual([{ episodeId: 11, state: 'importing', progress: 100 }])
  })
})
