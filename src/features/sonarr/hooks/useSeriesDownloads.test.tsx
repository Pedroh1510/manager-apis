import { act, renderHook } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSeriesDetail } from './useSeries'
import { useSeriesDownloads } from './useSeriesDownloads'
import * as api from '../services/api'
import type { EpisodeDownload } from '../services/types'
import { createTestQueryClient } from '../../../test/renderWithProviders'

vi.mock('../services/api')

const downloading: EpisodeDownload = { episodeId: 11, state: 'downloading', progress: 62 }
const other: EpisodeDownload = { episodeId: 12, state: 'queued', progress: 0 }

async function renderDownloads() {
  const client = createTestQueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const view = renderHook(() => ({ downloads: useSeriesDownloads(1), detail: useSeriesDetail(1) }), { wrapper })
  await act(() => vi.advanceTimersByTimeAsync(0))
  return view
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.mocked(api.fetchSeriesDetail).mockResolvedValue({ id: 1 } as never)
})
afterEach(() => vi.useRealTimers())

/** One poll, plus the 1ms timer TanStack Query uses to hand its answer to the page. */
async function nextPoll() {
  await act(() => vi.advanceTimersByTimeAsync(15_000))
  await act(() => vi.advanceTimersByTimeAsync(1))
}

describe('useSeriesDownloads', () => {
  it('gives the downloads by episode id and refetches every 15s while there is one', async () => {
    vi.mocked(api.fetchSeriesQueue).mockResolvedValue([downloading])
    const { result } = await renderDownloads()
    expect(result.current.downloads.get(11)).toEqual(downloading)
    expect(api.fetchSeriesQueue).toHaveBeenCalledWith(1)

    await act(() => vi.advanceTimersByTimeAsync(14_999))
    expect(api.fetchSeriesQueue).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(1))
    expect(api.fetchSeriesQueue).toHaveBeenCalledTimes(2)
    expect(api.fetchSeriesDetail).toHaveBeenCalledTimes(1)
  })

  it('does not poll an empty queue', async () => {
    vi.mocked(api.fetchSeriesQueue).mockResolvedValue([])
    await renderDownloads()
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(api.fetchSeriesQueue).toHaveBeenCalledTimes(1)
    expect(api.fetchSeriesDetail).toHaveBeenCalledTimes(1)
  })

  it('refreshes the detail when an episode leaves the queue, then stops with the last one', async () => {
    vi.mocked(api.fetchSeriesQueue).mockResolvedValueOnce([downloading, other]).mockResolvedValueOnce([other]).mockResolvedValue([])
    const { result } = await renderDownloads()
    await nextPoll()
    expect(api.fetchSeriesDetail).toHaveBeenCalledTimes(2)
    await nextPoll()
    expect(api.fetchSeriesDetail).toHaveBeenCalledTimes(3)
    expect(result.current.downloads.size).toBe(0)

    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(api.fetchSeriesQueue).toHaveBeenCalledTimes(3)
    expect(api.fetchSeriesDetail).toHaveBeenCalledTimes(3)
  })
})
