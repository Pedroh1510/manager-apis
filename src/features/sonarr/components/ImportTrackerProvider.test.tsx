import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../../../components/ui/Toast'
import { createTestQueryClient } from '../../../test/renderWithProviders'
import { IMPORT_TIMEOUT_MS, importKey, useImportTracker, type ImportTracker } from '../hooks/useImportTracker'
import { UPLOADS_QUERY_KEY } from '../lib/queryKeys'
import * as api from '../services/api'
import { ImportTrackerProvider } from './ImportTrackerProvider'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  startManualImport: vi.fn(),
  fetchCommandState: vi.fn(),
}))

const httpError = (error: string) => ({ isAxiosError: true, response: { status: 404, data: { error } }, message: 'x' })
const file = (path: string) => ({ path, seriesId: 2, episodeIds: [1] })

function renderTracker() {
  const client = createTestQueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ImportTrackerProvider>{children}</ImportTrackerProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
  const { result, unmount } = renderHook(() => useImportTracker(), { wrapper })
  const tracker = (): ImportTracker => result.current
  const isBusy = () => result.current.isImporting({ downloadId: 'D1' })
  return { tracker, isBusy, unmount, invalidate }
}

const poll = () => act(() => vi.advanceTimersByTimeAsync(2000))

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.mocked(api.startManualImport).mockReset().mockResolvedValue(392)
  vi.mocked(api.fetchCommandState).mockReset().mockResolvedValue({ state: 'pending', message: null })
})
afterEach(() => vi.useRealTimers())

describe('importKey', () => {
  it('keys a download by id and every upload-folder import as the folder', () => {
    expect(importKey({ downloadId: 'D1' })).toBe('download:D1')
    expect(importKey({ source: 'upload' })).toBe('upload')
    expect(importKey({ source: 'upload', seriesId: 7 })).toBe('upload')
  })
})

describe('ImportTrackerProvider', () => {
  it('shows one loading toast per import that becomes the success and refreshes the lists', async () => {
    const { tracker, isBusy, invalidate } = renderTracker()
    act(() => tracker().start({ title: 'Show.S01', source: { downloadId: 'D1' } }, [file('/a.mkv'), file('/b.mkv')]))
    expect(screen.getByRole('status')).toHaveTextContent('Importando 2 arquivos — Show.S01')
    expect(isBusy()).toBe(true)

    await poll()
    expect(api.fetchCommandState).toHaveBeenCalledWith(392)
    expect(screen.getByRole('status')).toHaveTextContent('Importando 2 arquivos — Show.S01')

    vi.mocked(api.fetchCommandState).mockResolvedValue({ state: 'completed', message: 'Manually imported 2 files' })
    await poll()
    expect(screen.getAllByRole('status')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent('Manually imported 2 files')
    expect(isBusy()).toBe(false)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['sonarr', 'import-queue'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: UPLOADS_QUERY_KEY })
  })

  it('falls back to a generic success and a singular count', async () => {
    const { tracker } = renderTracker()
    vi.mocked(api.fetchCommandState).mockResolvedValue({ state: 'completed', message: null })
    act(() => tracker().start({ title: 'Pasta de upload', source: { source: 'upload' } }, [file('/a.mkv')]))
    expect(screen.getByRole('status')).toHaveTextContent('Importando 1 arquivo — Pasta de upload')
    await poll()
    expect(screen.getByRole('status')).toHaveTextContent('Importação concluída')
  })

  it('a failed command turns the toast into an error that stays', async () => {
    const { tracker, isBusy, invalidate } = renderTracker()
    vi.mocked(api.fetchCommandState).mockResolvedValue({ state: 'failed', message: null })
    act(() => tracker().start({ title: 'Show', source: { downloadId: 'D1' } }, [file('/a.mkv')]))
    await poll()
    expect(screen.getByRole('alert')).toHaveTextContent('Importação falhou no Sonarr')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(invalidate).not.toHaveBeenCalled()
    expect(isBusy()).toBe(false)
  })

  it('send and poll network errors become error toasts and stop polling', async () => {
    const { tracker, isBusy } = renderTracker()
    vi.mocked(api.startManualImport).mockRejectedValueOnce(httpError('arquivo não encontrado'))
    act(() => tracker().start({ title: 'Show', source: { downloadId: 'D1' } }, [file('/a.mkv')]))
    expect(await screen.findByRole('alert')).toHaveTextContent('arquivo não encontrado')
    await waitFor(() => expect(isBusy()).toBe(false))
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))

    vi.mocked(api.fetchCommandState).mockRejectedValue(httpError('comando 392 não encontrado no Sonarr'))
    act(() => tracker().start({ title: 'Show', source: { downloadId: 'D1' } }, [file('/a.mkv')]))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(api.startManualImport).toHaveBeenCalledTimes(2)
    await poll()
    expect(await screen.findByRole('alert')).toHaveTextContent('comando 392 não encontrado no Sonarr')
    await poll()
    expect(api.fetchCommandState).toHaveBeenCalledTimes(1)
  })

  it('gives up after 5 minutes of a pending command', async () => {
    const { tracker, isBusy } = renderTracker()
    act(() => tracker().start({ title: 'Show', source: { downloadId: 'D1' } }, [file('/a.mkv')]))
    await act(() => vi.advanceTimersByTimeAsync(IMPORT_TIMEOUT_MS - 2000))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await poll()
    expect(screen.getByRole('alert')).toHaveTextContent('Sonarr não terminou a importação em 5 min, confira no Sonarr')
    const calls = vi.mocked(api.fetchCommandState).mock.calls.length
    await poll()
    expect(api.fetchCommandState).toHaveBeenCalledTimes(calls)
    expect(isBusy()).toBe(false)
    expect(IMPORT_TIMEOUT_MS).toBe(5 * 60 * 1000)
  })

  it('closing the loading toast keeps following and shows the result as a new toast', async () => {
    const { tracker } = renderTracker()
    act(() => tracker().start({ title: 'Show', source: { downloadId: 'D1' } }, [file('/a.mkv')]))
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    vi.mocked(api.fetchCommandState).mockResolvedValue({ state: 'completed', message: 'ok' })
    await poll()
    expect(screen.getByRole('status')).toHaveTextContent('ok')
  })

  it('runs imports in parallel, each with its own toast', async () => {
    const { tracker, isBusy } = renderTracker()
    vi.mocked(api.startManualImport).mockResolvedValueOnce(1).mockResolvedValueOnce(2)
    vi.mocked(api.fetchCommandState).mockImplementation(async (id) =>
      id === 1 ? { state: 'completed', message: 'um ok' } : { state: 'pending', message: null })
    act(() => tracker().start({ title: 'A', source: { downloadId: 'D1' } }, [file('/a.mkv')]))
    act(() => tracker().start({ title: 'Pasta de upload', source: { source: 'upload' } }, [file('/b.mkv')]))
    expect(tracker().isImporting({ source: 'upload', seriesId: 3 })).toBe(true)
    expect(screen.getAllByRole('status')).toHaveLength(2)

    await poll()
    expect(screen.getByText('um ok')).toBeInTheDocument()
    expect(screen.getByText('Importando 1 arquivo — Pasta de upload')).toBeInTheDocument()
    expect(isBusy()).toBe(false)
  })

  it('stops polling when the app unmounts', async () => {
    const { tracker, unmount } = renderTracker()
    act(() => tracker().start({ title: 'Show', source: { downloadId: 'D1' } }, [file('/a.mkv')]))
    await act(() => vi.advanceTimersByTimeAsync(0))
    unmount()
    await poll()
    expect(api.fetchCommandState).not.toHaveBeenCalled()
  })
})
