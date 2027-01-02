// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { AnimesFhdError, AnimesFhdRefusedError } from './animesFhdErrors.js'
import { DownloadQueue, type RunImport } from './downloadQueue.js'

/** Each episode waits until the test ends it. */
function controlled() {
  const started: number[] = []
  const pending = new Map<number, { end: (error?: Error) => void; report: Parameters<RunImport>[2]; signal: AbortSignal }>()
  const run: RunImport = ({ episodeId }, signal, report) => new Promise((resolve, reject) => {
    started.push(episodeId)
    signal.addEventListener('abort', () => reject(signal.reason as Error))
    pending.set(episodeId, { end: (error) => (error ? reject(error) : resolve()), report, signal })
  })
  const lines: string[] = []
  const queue = new DownloadQueue(run, createJsonLogger((line) => lines.push(line)))
  const end = async (episodeId: number, error?: Error) => {
    pending.get(episodeId)?.end(error)
    await new Promise((resolve) => setImmediate(resolve))
  }
  const states = (seriesId = 7) => queue.read(seriesId).episodes.map(({ episodeId, state }) => `${episodeId}:${state}`)
  return { queue, started, pending, lines, end, states }
}

describe('DownloadQueue', () => {
  it('downloads one episode at a time, in order, and forgets the imported ones', async () => {
    const { queue, started, end, states } = controlled()
    queue.enqueue(7, [1, 2, 3])
    expect(states()).toEqual(['1:downloading', '2:queued', '3:queued'])
    await end(1)
    expect([started, states()]).toEqual([[1, 2], ['2:downloading', '3:queued']])
    await end(2)
    await end(3)
    expect(queue.read(7)).toEqual({ episodes: [], stopped: null })
  })

  it('shows the stage and the progress', () => {
    const { queue, pending } = controlled()
    queue.enqueue(7, [1])
    pending.get(1)?.report({ state: 'downloading', progress: 42 })
    expect(queue.read(7).episodes).toEqual([{ episodeId: 1, state: 'downloading', progress: 42, message: null }])
    pending.get(1)?.report({ state: 'importing' })
    expect(queue.read(7).episodes).toEqual([{ episodeId: 1, state: 'importing', progress: null, message: null }])
  })

  it('stops everything at the first refusal and says why', async () => {
    const { queue, started, end, states } = controlled()
    queue.enqueue(7, [1, 2, 3])
    queue.enqueue(8, [20])
    await end(1, new AnimesFhdRefusedError('HTTP 403, DIRECT_ACCESS'))
    const reason = 'AnimesFHD recusou o download (HTTP 403, DIRECT_ACCESS)'
    expect(started).toEqual([1])
    expect(queue.read(7)).toEqual({ episodes: [{ episodeId: 1, state: 'refused', progress: null, message: reason }], stopped: { reason, remaining: 2 } })
    expect(queue.read(8)).toEqual({ episodes: [], stopped: { reason, remaining: 1 } })
    // "Tentar de novo" is a person asking again.
    queue.enqueue(7, [1])
    expect([started, states(), queue.read(7).stopped]).toEqual([[1, 1], ['1:downloading'], null])
  })

  it('another failure stays on its episode and the queue goes on', async () => {
    const { queue, started, lines, end } = controlled()
    queue.enqueue(7, [1, 2])
    await end(1, new AnimesFhdError('AnimesFHD respondeu HTTP 500'))
    expect(started).toEqual([1, 2])
    expect(queue.read(7).episodes[0]).toEqual({ episodeId: 1, state: 'failed', progress: null, message: 'AnimesFHD respondeu HTTP 500' })
    expect(queue.read(7).stopped).toBeNull()
    expect(lines.join()).toContain('AnimesFHD respondeu HTTP 500')
  })

  it('an unexpected error shows its code, not its text', async () => {
    const { queue, end } = controlled()
    queue.enqueue(7, [1])
    await end(1, Object.assign(new Error('ENOSPC: /downloads/x'), { code: 'ENOSPC' }))
    expect(queue.read(7).episodes[0].message).toBe('falha no servidor (ENOSPC)')
  })

  it('stops a series on request, and goes on with the others', async () => {
    const { queue, started, pending, states } = controlled()
    queue.enqueue(7, [1, 2])
    queue.enqueue(8, [20])
    queue.stop(7)
    await vi.waitFor(() => expect(started).toEqual([1, 20]))
    expect(pending.get(1)?.signal.aborted).toBe(true)
    expect([states(7), states(8)]).toEqual([[], ['20:downloading']])
    queue.enqueue(7, [2])
    expect(states(7)).toEqual(['2:queued'])
  })

  it('does not take the file from Sonarr in the middle of an import', async () => {
    const { queue, pending, started, end, states } = controlled()
    queue.enqueue(7, [1, 2])
    pending.get(1)?.report({ state: 'importing' })
    queue.stop(7)
    expect([pending.get(1)?.signal.aborted, states()]).toEqual([false, ['1:importing']])
    await end(1)
    expect([started, states()]).toEqual([[1], []])
  })

  it('does not repeat what is already waiting or running', () => {
    const { queue, states } = controlled()
    queue.enqueue(7, [1, 2])
    queue.enqueue(7, [2, 1, 3])
    expect(states()).toEqual(['1:downloading', '2:queued', '3:queued'])
  })
})
