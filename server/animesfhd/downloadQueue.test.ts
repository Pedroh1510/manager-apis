// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { DubbedSiteError, NoDubbedEpisodeError, SiteRefusedError, SiteBlockedError, UnfitVideoError, type FailedRequest } from './siteErrors.js'
import { ANIMESFHD, FENIXFLIX } from './dubbedSources.js'
import { DownloadQueue, EPISODE_GAP_MS, type RunImport } from './downloadQueue.js'
import type { SiteBlock } from './siteLimits.js'

/** As SiteClient leaves an error of a request. */
const ofRequest = (error: DubbedSiteError, request: Partial<FailedRequest> = {}) => Object.assign(error, { request: { source: 'fenixflix', step: 'link', host: 'fenix.example', status: 500, ...request } })
const BLOCK: SiteBlock = { reason: 'refused', until: '2027-01-02T17:55:00Z', blocksSearch: true }

/** Each episode waits until the test ends it. */
function controlled(gapMs = 0) {
  const site: { block: SiteBlock | null; reserveBlock: SiteBlock | null } = { block: null, reserveBlock: null }
  const started: number[] = []
  const pending = new Map<number, { end: (error?: Error) => void; report: Parameters<RunImport>[2]; signal: AbortSignal }>()
  const run: RunImport = ({ episodeId }, signal, report) => new Promise((resolve, reject) => {
    started.push(episodeId)
    signal.addEventListener('abort', () => reject(signal.reason as Error))
    pending.set(episodeId, { end: (error) => (error ? reject(error) : resolve()), report, signal })
  })
  const lines: string[] = []
  const queue = new DownloadQueue({ run, logger: createJsonLogger((line) => lines.push(line)), limits: { fenixflix: { source: FENIXFLIX, readBlock: () => site.block }, animesfhd: { source: ANIMESFHD, readBlock: () => site.reserveBlock } }, gapMs })
  const end = async (episodeId: number, error?: Error) => {
    pending.get(episodeId)?.end(error)
    await new Promise((resolve) => setImmediate(resolve))
  }
  const states = (seriesId = 7) => queue.read(seriesId).episodes.map(({ episodeId, state }) => `${episodeId}:${state}`)
  return { queue, site, started, pending, lines, end, states }
}

describe('DownloadQueue', () => {
  it('downloads one episode at a time, in order, and forgets the imported ones', async () => {
    const { queue, started, end, states } = controlled()
    queue.enqueue(7, [1, 2, 3], 'fenixflix')
    expect(states()).toEqual(['1:downloading', '2:queued', '3:queued'])
    await end(1)
    expect([started, states()]).toEqual([[1, 2], ['2:downloading', '3:queued']])
    await end(2)
    await end(3)
    expect(queue.read(7)).toEqual({ episodes: [], stopped: null })
  })

  it('shows the stage and the progress', () => {
    const { queue, pending } = controlled()
    queue.enqueue(7, [1], 'fenixflix')
    pending.get(1)?.report({ state: 'downloading', progress: 42 })
    expect(queue.read(7).episodes).toEqual([{ episodeId: 1, state: 'downloading', progress: 42, message: null, source: 'fenixflix' }])
    pending.get(1)?.report({ state: 'importing' })
    expect(queue.read(7).episodes).toEqual([{ episodeId: 1, state: 'importing', progress: null, message: null, source: 'fenixflix' }])
  })

  it('stops everything at the first refusal and says why', async () => {
    const { queue, started, end, states } = controlled()
    queue.enqueue(7, [1, 2, 3], 'fenixflix')
    queue.enqueue(8, [20], 'fenixflix')
    await end(1, ofRequest(new SiteRefusedError(FENIXFLIX, 'HTTP 403, DIRECT_ACCESS'), { step: 'video', status: 403 }))
    const reason = 'FenixFlix recusou o download (HTTP 403, DIRECT_ACCESS)'
    expect(started).toEqual([1])
    expect(queue.read(7)).toEqual({ episodes: [{ episodeId: 1, state: 'refused', progress: null, message: reason, source: 'fenixflix' }], stopped: { reason, remaining: 2 } })
    expect(queue.read(8)).toEqual({ episodes: [], stopped: { reason, remaining: 1 } })
    // "Tentar de novo" is a person asking again.
    queue.enqueue(7, [1], 'fenixflix')
    expect([started, states(), queue.read(7).stopped]).toEqual([[1, 1], ['1:downloading'], null])
  })

  it('stops at any other failure of a request too, and logs which one it was', async () => {
    const { queue, started, lines, end } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    const reason = 'FenixFlix respondeu HTTP 500'
    await end(1, ofRequest(new DubbedSiteError(reason, { isCloudflare: true })))
    expect(started).toEqual([1])
    expect(queue.read(7)).toEqual({ episodes: [{ episodeId: 1, state: 'failed', progress: null, message: reason, source: 'fenixflix' }], stopped: { reason, remaining: 1 } })
    expect(lines.map((line) => JSON.parse(line))).toEqual([expect.objectContaining({ msg: 'dubbed download failed', seriesId: 7, episodeId: 1, reason, step: 'link', host: 'fenix.example', status: 500, cloudflare: true })])
  })

  it('a bad file or a failure outside the site stays on its episode, and the queue goes on', async () => {
    const { queue, started, end, states } = controlled()
    queue.enqueue(7, [1, 2, 3], 'fenixflix')
    await end(1, ofRequest(new UnfitVideoError('vídeo menor que o mínimo de 20 MB'), { step: 'video', status: 200 }))
    await end(2, new DubbedSiteError('conversão para MKV falhou'))
    expect(started).toEqual([1, 2, 3])
    expect([states(), queue.read(7).stopped]).toEqual([['1:failed', '2:failed', '3:downloading'], null])
  })

  it('asks for nothing during a block: what waits leaves the queue as if never asked', async () => {
    const { queue, site, started, end } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    // The search was refused while the first one downloaded.
    site.block = BLOCK
    await end(1)
    expect(started).toEqual([1])
    expect(queue.read(7)).toEqual({ episodes: [], stopped: { reason: expect.stringContaining('FenixFlix recusou; tente depois de 14:55'), remaining: 1 } })
    site.block = { ...BLOCK, reason: 'dailyLimit' }
    queue.enqueue(7, [1, 2], 'fenixflix')
    expect([started, queue.read(7)]).toEqual([[1], { episodes: [], stopped: { reason: 'Teto diário do FenixFlix atingido', remaining: 2 } }])
  })

  it('an episode blocked before its request counts as not asked, without an error', async () => {
    const { queue, lines, end } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    await end(1, new SiteBlockedError('fenixflix', 'FenixFlix recusou; tente depois de 14:55'))
    expect([queue.read(7), lines]).toEqual([{ episodes: [], stopped: { reason: 'FenixFlix recusou; tente depois de 14:55', remaining: 2 } }, []])
  })

  it('an unexpected error shows its code, not its text', async () => {
    const { queue, end } = controlled()
    queue.enqueue(7, [1], 'fenixflix')
    await end(1, Object.assign(new Error('ENOSPC: /downloads/x'), { code: 'ENOSPC' }))
    expect(queue.read(7).episodes[0].message).toBe('falha no servidor (ENOSPC)')
  })

  it('stops a series on request, and goes on with the others', async () => {
    const { queue, started, pending, states } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    queue.enqueue(8, [20], 'fenixflix')
    queue.stop(7)
    await vi.waitFor(() => expect(started).toEqual([1, 20]))
    expect(pending.get(1)?.signal.aborted).toBe(true)
    expect([states(7), states(8)]).toEqual([[], ['20:downloading']])
    queue.enqueue(7, [2], 'fenixflix')
    expect(states(7)).toEqual(['2:queued'])
  })

  it('does not take the file from Sonarr in the middle of an import', async () => {
    const { queue, pending, started, end, states } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    pending.get(1)?.report({ state: 'importing' })
    queue.stop(7)
    expect([pending.get(1)?.signal.aborted, states()]).toEqual([false, ['1:importing']])
    await end(1)
    expect([started, states()]).toEqual([[1], []])
  })

  it('reads the whole server in queue order, with the series that stopped', async () => {
    const { queue, end } = controlled()
    queue.enqueue(7, [1], 'fenixflix')
    queue.enqueue(8, [20, 21], 'fenixflix')
    queue.enqueue(7, [2], 'fenixflix')
    const waiting = { state: 'queued', progress: null, message: null, source: 'fenixflix' }
    expect(queue.readAll()).toEqual({
      items: [{ seriesId: 7, episodeId: 1, state: 'downloading', progress: 0, message: null, source: 'fenixflix' }, { seriesId: 8, episodeId: 20, ...waiting }, { seriesId: 8, episodeId: 21, ...waiting }, { seriesId: 7, episodeId: 2, ...waiting }],
      stoppedSeries: [],
    })
    await end(1, ofRequest(new SiteRefusedError(FENIXFLIX, 'HTTP 403'), { step: 'video', status: 403 }))
    const reason = 'FenixFlix recusou o download (HTTP 403)'
    expect(queue.readAll()).toEqual({
      items: [{ seriesId: 7, episodeId: 1, state: 'refused', progress: null, message: reason, source: 'fenixflix' }],
      stoppedSeries: [{ seriesId: 7, reason, remaining: 1 }, { seriesId: 8, reason, remaining: 2 }],
    })
  })

  it('does not repeat what is already waiting or running', () => {
    const { queue, states } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    queue.enqueue(7, [2, 1, 3], 'fenixflix')
    expect(states()).toEqual(['1:downloading', '2:queued', '3:queued'])
  })
})

describe('DownloadQueue sources', () => {
  it('a refusal of the reserve stays on its episode, and the queue of FenixFlix goes on', async () => {
    const { queue, started, pending, end } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    for (const [id, error] of [[1, new SiteRefusedError(ANIMESFHD, 'HTTP 403')], [2, new DubbedSiteError('AnimesFHD respondeu HTTP 500')]] as const) {
      pending.get(id)?.report({ state: 'downloading', progress: 0, source: 'animesfhd' })
      await end(id, ofRequest(error, { source: 'animesfhd' }))
    }
    expect(started).toEqual([1, 2])
    expect(queue.read(7)).toEqual({
      episodes: [
        { episodeId: 1, state: 'refused', progress: null, message: 'AnimesFHD recusou o download (HTTP 403)', source: 'animesfhd' },
        { episodeId: 2, state: 'failed', progress: null, message: 'AnimesFHD respondeu HTTP 500', source: 'animesfhd' },
      ],
      stopped: null,
    })
  })

  it('a failure stops only what starts at the same source', async () => {
    const { queue, started, states, end } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    queue.enqueue(8, [20], 'animesfhd')
    await end(1, ofRequest(new SiteRefusedError(FENIXFLIX, 'HTTP 503')))
    expect([started, states(7), queue.read(7).stopped?.remaining, states(8)]).toEqual([[1, 20], ['1:refused'], 1, ['20:downloading']])
  })

  it('a block of one source leaves the other going', () => {
    const { queue, site, started } = controlled()
    site.block = BLOCK
    queue.enqueue(7, [1], 'fenixflix')
    queue.enqueue(8, [20], 'animesfhd')
    expect([started, queue.read(7).stopped?.reason]).toEqual([[20], expect.stringContaining('FenixFlix recusou')])
  })

  it('an episode nobody has dubbed ends with the reason, without an error', async () => {
    const { queue, started, lines, end } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    await end(1, new NoDubbedEpisodeError('sem'))
    expect(started).toEqual([1, 2])
    expect(queue.read(7)).toMatchObject({ episodes: [{ episodeId: 1, state: 'unavailable', message: 'sem' }, { episodeId: 2 }], stopped: null })
    expect(lines.map((line) => JSON.parse(line).level)).not.toContain('error')
    await end(2)
    queue.enqueue(7, [1], 'fenixflix')
    expect(queue.read(7).episodes[0].state).toBe('downloading')
  })

  it('stops only what comes from one source when told so', () => {
    const { queue, pending, states } = controlled()
    queue.enqueue(7, [1, 2], 'fenixflix')
    queue.stop(7, 'animesfhd')
    expect([pending.get(1)?.signal.aborted, states()]).toEqual([false, ['1:downloading', '2:queued']])
    pending.get(1)?.report({ state: 'downloading', progress: 0, source: 'animesfhd' })
    queue.stop(7, 'animesfhd')
    expect([pending.get(1)?.signal.aborted, states()]).toEqual([true, ['1:downloading', '2:queued']])
  })
})

describe('DownloadQueue gap', () => {
  afterEach(() => void vi.useRealTimers())
  const flush = () => vi.advanceTimersByTimeAsync(0)

  it('waits 10 s after an episode before the next, whoever asks for it', async () => {
    vi.useFakeTimers()
    const { queue, started, pending, states } = controlled(EPISODE_GAP_MS)
    expect(EPISODE_GAP_MS).toBe(10_000)
    queue.enqueue(7, [1, 2], 'fenixflix')
    expect(started).toEqual([1])
    pending.get(1)?.end()
    await flush()
    queue.enqueue(8, [20], 'fenixflix')
    await vi.advanceTimersByTimeAsync(9_999)
    expect([started, states()]).toEqual([[1], ['2:queued']])
    await vi.advanceTimersByTimeAsync(1)
    expect(started).toEqual([1, 2])
    pending.get(2)?.end(new Error('x'))
    await flush()
    queue.stop(8)
    queue.enqueue(7, [2], 'fenixflix')
    await vi.advanceTimersByTimeAsync(9_999)
    expect(started).toEqual([1, 2])
    await vi.advanceTimersByTimeAsync(1)
    expect(started).toEqual([1, 2, 2])
  })

  it('a stop during the wait leaves nothing to start', async () => {
    vi.useFakeTimers()
    const { queue, started, pending, states } = controlled(EPISODE_GAP_MS)
    queue.enqueue(7, [1, 2], 'fenixflix')
    pending.get(1)?.end()
    await flush()
    queue.stop(7)
    await vi.advanceTimersByTimeAsync(60_000)
    expect([started, states()]).toEqual([[1], []])
  })
})
