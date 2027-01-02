import { cleanup, render, screen } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from './router'
import { ToastProvider } from './components/ui/Toast'
import { ImportTrackerProvider } from './features/sonarr/components/ImportTrackerProvider'
import { createTestQueryClient } from './test/renderWithProviders'
import * as mangasApi from './features/mangas/services/api'
import * as queuesApi from './features/queues/services/api'
import * as configApi from './features/server-config/services/api'
import * as torrentsApi from './features/torrents/services/api'
import * as sonarrApi from './features/sonarr/services/api'
import * as translationsApi from './features/translations/services/api'
import * as animeSeasonApi from './features/anime-season/services/api'

vi.mock('./features/mangas/services/api')
vi.mock('./features/queues/services/api')
vi.mock('./features/server-config/services/api')
vi.mock('./features/torrents/services/api')
vi.mock('./features/sonarr/services/api')
vi.mock('./features/translations/services/api')
vi.mock('./features/anime-season/services/api')

function renderAt(path: string) {
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <ToastProvider>
        <ImportTrackerProvider>
          <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
        </ImportTrackerProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(mangasApi.fetchPlugins).mockResolvedValue([])
  vi.mocked(mangasApi.fetchMangaList).mockResolvedValue([
    { idManga: 1, title: 'Naruto', createdAt: '', updatedAt: '', connectors: [] },
  ])
  vi.mocked(mangasApi.fetchChapters).mockResolvedValue([])
  vi.mocked(queuesApi.fetchMangasQueuesSummary).mockResolvedValue([])
  vi.mocked(queuesApi.fetchRssQueuesSummary).mockResolvedValue([])
  vi.mocked(configApi.fetchServerConfig).mockResolvedValue({ qbittorrent: true, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false })
  vi.mocked(sonarrApi.fetchSeriesList).mockResolvedValue([])
  vi.mocked(sonarrApi.fetchSeriesQueue).mockResolvedValue([])
  vi.mocked(sonarrApi.fetchSeriesDetail).mockResolvedValue({
    id: 1, tvdbId: null, imdbId: null, title: 'The Wire', alternateTitles: [], year: 2002, status: 'ended', network: 'HBO', overview: '', sizeOnDisk: 0, episodeFileCount: 0, episodeCount: 0, seasons: [],
  })
  vi.mocked(torrentsApi.fetchTorrents).mockResolvedValue({
    counts: { downloading: 0, completed: 0, queued: 0, stopped: 0 }, overallEtaSeconds: null, etaUnknownCount: 0, active: [],
  })
})

describe('router', () => {
  it('resolves the translations page before the series detail route', async () => {
    vi.mocked(translationsApi.fetchTranslationQueue).mockResolvedValue({ queued: [], translating: [], failed: [], completed: [], completedTotal: 0, completedLastWeek: 0 })
    vi.mocked(translationsApi.fetchTranslatorStatus).mockResolvedValue({ state: 'not_configured', model: 'legendas-ptbr', hasModel: false, reason: null })
    renderAt('/sonarr/traducoes')
    expect(await screen.findByRole('heading', { name: 'Traduções', level: 1 })).toBeInTheDocument()
  })

  it('resolves fixed routes before the manga detail route', async () => {
    renderAt('/mangas/list')
    expect(await screen.findByRole('heading', { name: 'Mangás' })).toBeInTheDocument()
  })

  it('resolves fixed routes before the manga detail route (admin)', async () => {
    renderAt('/mangas/admin')
    expect(await screen.findByRole('heading', { name: 'Configurações', level: 1 })).toBeInTheDocument()
    expect(screen.queryByText('Mangá não encontrado')).not.toBeInTheDocument()
  })

  it('resolves fixed routes before the manga detail route (detail)', async () => {
    renderAt('/mangas/1')
    expect(await screen.findByRole('heading', { name: 'Naruto' })).toBeInTheDocument()
  })

  it('routes /mangas/sugestoes to the suggestions page', async () => {
    vi.mocked(mangasApi.fetchCoverSuggestions).mockResolvedValue({ suggestions: [], conflicts: [] })
    renderAt('/mangas/sugestoes')
    expect(await screen.findByRole('heading', { name: 'Sugestões', level: 1 })).toBeInTheDocument()
    expect(screen.queryByText('Mangá não encontrado')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sugestões' })).toHaveAttribute('href', '/mangas/sugestoes')
  })

  it('resolves fixed routes before the manga detail route (queues)', async () => {
    renderAt('/filas')
    expect(await screen.findByRole('heading', { name: 'Filas', level: 1 })).toBeInTheDocument()
  })

  it('renders the torrents page at /torrents', async () => {
    renderAt('/torrents')
    expect(await screen.findByRole('heading', { name: 'Torrents', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('navigation')).toBeInTheDocument()
  })

  it('renders the sonarr library and detail routes', async () => {
    renderAt('/sonarr')
    expect(await screen.findByRole('heading', { name: 'Séries', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('navigation')).toBeInTheDocument()
    cleanup()

    renderAt('/sonarr/1')
    expect(await screen.findByRole('heading', { name: 'The Wire', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('navigation')).toBeInTheDocument()
  })

  it('anime seasons route renders the season page', async () => {
    vi.mocked(animeSeasonApi.fetchAnimeSeason).mockResolvedValue({ items: [], truncated: false })
    renderAt('/anime/temporadas?ano=2025&estacao=verao')
    expect(await screen.findByRole('heading', { name: 'Verão 2025', level: 1 })).toBeInTheDocument()
    expect(await screen.findByText('Nenhum anime nesta temporada')).toBeInTheDocument()
  })

  it('renders the add series, missing and import routes instead of a series detail', async () => {
    vi.mocked(sonarrApi.fetchMissing).mockResolvedValue({ page: 1, pageSize: 20, totalRecords: 0, records: [] })
    renderAt('/sonarr/adicionar')
    expect(await screen.findByRole('heading', { name: 'Adicionar série', level: 1 })).toBeInTheDocument()
    cleanup()

    renderAt('/sonarr/faltantes')
    expect(await screen.findByRole('heading', { name: 'Faltantes', level: 1 })).toBeInTheDocument()
    cleanup()

    vi.mocked(sonarrApi.fetchStuckDownloads).mockResolvedValue([])
    renderAt('/sonarr/importar')
    expect(await screen.findByRole('heading', { name: 'Importar', level: 1 })).toBeInTheDocument()
    expect(sonarrApi.fetchSeriesDetail).not.toHaveBeenCalledWith(NaN)
  })
})
