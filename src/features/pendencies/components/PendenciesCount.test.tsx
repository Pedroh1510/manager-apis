import { act, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import * as api from '../services/api'
import { PENDENCY_REPORT } from '../test/fixtures'
import { PendenciesCount } from './PendenciesCount'

vi.mock('../services/api')

beforeEach(() => void vi.resetAllMocks())
afterEach(() => void vi.useRealTimers())

describe('PendenciesCount', () => {
  it('shows the count and asks again every 5 min', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(api.fetchPendencies).mockResolvedValue(PENDENCY_REPORT)
    renderWithProviders(<PendenciesCount />)
    expect(await screen.findByText('3')).toBeInTheDocument()
    vi.mocked(api.fetchPendencies).mockResolvedValue({ ...PENDENCY_REPORT, count: 7 })
    await act(() => vi.advanceTimersByTimeAsync(4 * 60_000))
    expect(screen.getByText('3')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(61_000))
    expect(screen.getByText('7')).toBeInTheDocument()
  })

  it('shows nothing with zero or when the server fails', async () => {
    const answers = [() => Promise.resolve({ ...PENDENCY_REPORT, count: 0 }), () => Promise.reject(new Error('offline'))]
    for (const answer of answers) {
      vi.mocked(api.fetchPendencies).mockReset().mockImplementation(answer)
      const { container, unmount } = renderWithProviders(<PendenciesCount />)
      await waitFor(() => expect(api.fetchPendencies).toHaveBeenCalled())
      await act(async () => {})
      expect(container.querySelector('span')).toBeNull()
      unmount()
    }
  })
})
