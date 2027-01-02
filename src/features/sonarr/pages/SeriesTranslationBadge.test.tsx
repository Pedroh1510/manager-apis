import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import * as configApi from '../../server-config/services/api'
import * as translationsApi from '../../translations/services/api'
import * as api from '../services/api'
import type { SeriesDetail, SeriesSummary } from '../services/types'
import { SeriesDetailPage } from './SeriesDetailPage'
import { SeriesLibraryPage } from './SeriesLibraryPage'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchSeriesList: vi.fn(),
  fetchSeriesDetail: vi.fn(),
  fetchSeriesQueue: vi.fn().mockResolvedValue([]),
  fetchLanguageMode: vi.fn(),
  setLanguageMode: vi.fn(),
}))
vi.mock('../../server-config/services/api')
vi.mock('../../translations/services/api')

const summary = (id: number, title: string): SeriesSummary => ({
  id, title, alternateTitles: [], year: 2002, status: 'ended', network: '', episodeFileCount: 1, episodeCount: 1, sizeOnDisk: 0, added: '',
})
const detail: SeriesDetail = {
  id: 1, tvdbId: null, imdbId: null, title: 'Primal', alternateTitles: [], year: 2019, status: 'ended', network: '', overview: '', sizeOnDisk: 0, episodeFileCount: 0, episodeCount: 0, seasons: [],
}
const config = (lingarr: boolean) => ({ qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr })
const card = (name: string) => screen.getByText(name).closest('a') as HTMLElement

beforeEach(() => {
  vi.mocked(configApi.fetchServerConfig).mockReset().mockResolvedValue(config(true))
  vi.mocked(translationsApi.fetchSeriesTranslations).mockReset().mockResolvedValue([{ seriesId: 1, state: 'translating' }, { seriesId: 2, state: 'translated' }])
  vi.mocked(api.fetchSeriesList).mockResolvedValue([summary(1, 'Primal'), summary(2, 'Andor'), summary(3, 'The Wire')])
  vi.mocked(api.fetchSeriesDetail).mockResolvedValue(detail)
  vi.mocked(api.fetchLanguageMode).mockResolvedValue({ mode: 'translated', warning: null, canRetry: false })
})

describe('series translation badge', () => {
  it('marks the library cards the server names', async () => {
    renderWithProviders(<SeriesLibraryPage />)
    expect(await screen.findByText('Traduzindo')).toBeInTheDocument()
    expect(within(card('Primal')).getByText('Traduzindo')).toBeInTheDocument()
    expect(within(card('Andor')).getByText('Traduzido')).toBeInTheDocument()
    expect(within(card('The Wire')).queryByText(/Traduzi/)).not.toBeInTheDocument()
  })

  it('marks the series page', async () => {
    renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/1', path: '/sonarr/:seriesId' })
    expect(await screen.findByText('Traduzindo')).toBeInTheDocument()
  })

  it('follows a language mode change', async () => {
    vi.mocked(api.setLanguageMode).mockResolvedValue({ mode: 'dubbed', warning: null, canRetry: false })
    renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/1', path: '/sonarr/:seriesId' })
    await screen.findByText('Traduzindo')
    vi.mocked(translationsApi.fetchSeriesTranslations).mockResolvedValue([])
    fireEvent.change(await screen.findByRole('combobox', { name: 'Modo de idioma' }), { target: { value: 'dubbed' } })
    await waitFor(() => expect(screen.queryByText('Traduzindo')).not.toBeInTheDocument())
  })

  it('asks nothing without lingarr', async () => {
    vi.mocked(configApi.fetchServerConfig).mockResolvedValue(config(false))
    renderWithProviders(<SeriesLibraryPage />)
    await screen.findByText('Primal')
    await waitFor(() => expect(configApi.fetchServerConfig).toHaveBeenCalled())
    expect(translationsApi.fetchSeriesTranslations).not.toHaveBeenCalled()
  })

  it('a failed read leaves the library without badges', async () => {
    vi.mocked(translationsApi.fetchSeriesTranslations).mockRejectedValue(new Error('timeout'))
    renderWithProviders(<SeriesLibraryPage />)
    await screen.findByText('Primal')
    await waitFor(() => expect(translationsApi.fetchSeriesTranslations).toHaveBeenCalled())
    expect(screen.queryByText(/Traduzi|timeout/)).not.toBeInTheDocument()
  })
})
