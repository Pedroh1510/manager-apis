import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SeriesDetailPage } from './SeriesDetailPage'
import * as api from '../services/api'
import type { SeriesDetail, SeriesTranslation } from '../services/types'
import { renderWithProviders } from '../../../test/renderWithProviders'
import * as configApi from '../../server-config/services/api'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchSeriesDetail: vi.fn(),
  fetchSeriesTranslation: vi.fn(),
  setSeriesTranslation: vi.fn(),
}))
vi.mock('../../server-config/services/api')

const NAME = 'Traduzir pt-BR'
const NOT_SYNCED = 'The Wire ainda não foi sincronizada no Lingarr'
const LINGARR_DOWN = 'Lingarr indisponível em http://lingarr:9876: timeout'

const wire: SeriesDetail = {
  id: 1, title: 'The Wire', alternateTitles: [], year: 2002, status: 'ended', network: 'HBO', overview: '', sizeOnDisk: 0,
  episodeFileCount: 0, episodeCount: 0, seasons: [],
}

const httpError = (status: number, error: string) => ({ isAxiosError: true, response: { status, data: { error } }, message: 'x' })
const mockLingarr = (lingarr: boolean) =>
  vi.mocked(configApi.fetchServerConfig).mockResolvedValue({ qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr })
const renderDetail = () => renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/1', path: '/sonarr/:seriesId' })

beforeEach(() => {
  mockLingarr(true)
  vi.mocked(api.fetchSeriesDetail).mockReset().mockResolvedValue(wire)
  vi.mocked(api.fetchSeriesTranslation).mockReset().mockResolvedValue({ state: 'off' })
  vi.mocked(api.setSeriesTranslation).mockReset()
})

describe('series translation switch', () => {
  it('shows the current state', async () => {
    const off = renderDetail()
    expect(await screen.findByRole('switch', { name: NAME })).toHaveAttribute('aria-checked', 'false')
    expect(api.fetchSeriesTranslation).toHaveBeenCalledWith(1)
    off.unmount()

    vi.mocked(api.fetchSeriesTranslation).mockResolvedValue({ state: 'on' })
    renderDetail()
    expect(await screen.findByRole('switch', { name: NAME })).toHaveAttribute('aria-checked', 'true')
  })

  it('is hidden and asks nothing when lingarr is not configured', async () => {
    mockLingarr(false)
    renderDetail()
    await screen.findByRole('heading', { level: 1, name: 'The Wire' })
    await waitFor(() => expect(configApi.fetchServerConfig).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByText(NAME)).not.toBeInTheDocument()
    expect(api.fetchSeriesTranslation).not.toHaveBeenCalled()
  })

  it('turns on, disabled while saving, then shows the saved state', async () => {
    let save!: (saved: SeriesTranslation) => void
    vi.mocked(api.setSeriesTranslation).mockReturnValue(new Promise((resolve) => { save = resolve }))
    renderDetail()
    fireEvent.click(await screen.findByRole('switch', { name: NAME }))

    await waitFor(() => expect(screen.getByRole('switch', { name: NAME })).toBeDisabled())
    expect(api.setSeriesTranslation).toHaveBeenCalledWith(1, true)
    save({ state: 'on' })
    expect(await screen.findByRole('status')).toHaveTextContent('Tradução pt-BR ativada')
    expect(screen.getByRole('switch', { name: NAME })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: NAME })).toBeEnabled()
  })

  it('turns off', async () => {
    vi.mocked(api.fetchSeriesTranslation).mockResolvedValue({ state: 'on' })
    vi.mocked(api.setSeriesTranslation).mockResolvedValue({ state: 'off' })
    renderDetail()
    fireEvent.click(await screen.findByRole('switch', { name: NAME }))
    expect(await screen.findByRole('status')).toHaveTextContent('Tradução pt-BR desativada')
    expect(api.setSeriesTranslation).toHaveBeenCalledWith(1, false)
    expect(screen.getByRole('switch', { name: NAME })).toHaveAttribute('aria-checked', 'false')
  })

  it('a failed save shows the error and keeps the state', async () => {
    vi.mocked(api.setSeriesTranslation).mockRejectedValue(httpError(502, LINGARR_DOWN))
    renderDetail()
    fireEvent.click(await screen.findByRole('switch', { name: NAME }))
    expect(await screen.findByRole('alert')).toHaveTextContent(LINGARR_DOWN)
    expect(screen.getByRole('switch', { name: NAME })).toHaveAttribute('aria-checked', 'false')
  })

  it('a series not synced yet shows why it cannot be turned on', async () => {
    vi.mocked(api.fetchSeriesTranslation).mockResolvedValue({ state: 'unavailable', message: NOT_SYNCED })
    renderDetail()
    expect(await screen.findByText(NOT_SYNCED)).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: NAME })).toBeDisabled()
  })

  it('a failed read toasts the error and never shows a made-up state', async () => {
    vi.mocked(api.fetchSeriesTranslation).mockRejectedValue(httpError(502, LINGARR_DOWN))
    renderDetail()
    expect(await screen.findByRole('alert')).toHaveTextContent(LINGARR_DOWN)
    expect(screen.queryByRole('switch', { name: NAME })).not.toBeInTheDocument()
    expect(screen.getByText('Traduzir pt-BR: estado desconhecido')).toBeInTheDocument()
  })
})
