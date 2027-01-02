import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../components/ui/Toast'
import { createTestQueryClient } from '../../../test/renderWithProviders'
import type { SeriesDetail } from '../services/types'
import { useDeleteFromDisk } from './useDeleteFromDisk'

const goBack = vi.hoisted(() => vi.fn())
vi.mock('./useGoBack', () => ({ useGoBack: () => goBack }))
vi.mock('../services/api', () => ({ deleteSeries: vi.fn().mockResolvedValue(undefined) }))

const series: SeriesDetail = {
  id: 1, tvdbId: null, imdbId: null, title: 'The Wire', alternateTitles: [], year: 2002, status: 'ended', network: 'HBO', overview: '', sizeOnDisk: 0, episodeFileCount: 0, episodeCount: 0, seasons: [],
}

it('drops the cached detail even when leaving unmounts the page before it renders the success', async () => {
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(['sonarr', 'series', 1], series)
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  )
  const { result, unmount } = renderHook(() => useDeleteFromDisk(series), { wrapper })
  goBack.mockImplementation(unmount)

  act(() => result.current.remove({ kind: 'series' }, false))

  await waitFor(() => expect(goBack).toHaveBeenCalledOnce())
  expect(queryClient.getQueryData(['sonarr', 'series', 1])).toBeUndefined()
})
