import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'
import { Layout } from './components/Layout/Layout'
import { GlobalStatusPage } from './features/status/pages/GlobalStatusPage'
import { RSSQueryPage } from './features/anime-rss/pages/RSSQueryPage'
import { AnimeRssAdminPage } from './features/anime-rss/pages/AdminPage'
import { MangasAdminPage } from './features/mangas/pages/AdminPage'
import { MangasListPage } from './features/mangas/pages/MangasPage'
import { MangaDetailPage } from './features/mangas/pages/MangaDetailPage'
import { SuggestionsPage } from './features/mangas/pages/SuggestionsPage'
import { QueuesPage } from './features/queues/pages/QueuesPage'
import { PendenciesPage } from './features/pendencies/pages/PendenciesPage'
import { TdarrPage } from './features/tdarr/pages/TdarrPage'
import { TorrentsPage } from './features/torrents/pages/TorrentsPage'
import { SeriesLibraryPage } from './features/sonarr/pages/SeriesLibraryPage'
import { SeriesDetailPage } from './features/sonarr/pages/SeriesDetailPage'
import { AddSeriesPage } from './features/sonarr/pages/AddSeriesPage'
import { MissingEpisodesPage } from './features/sonarr/pages/MissingEpisodesPage'
import { ManualImportPage } from './features/sonarr/pages/ManualImportPage'
import { CalendarPage } from './features/sonarr/pages/CalendarPage'
import { TranslationsPage } from './features/translations/pages/TranslationsPage'
import { AnimeSeasonPage } from './features/anime-season/pages/AnimeSeasonPage'

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Navigate to='/status' replace /> },
      { path: 'status', element: <GlobalStatusPage /> },
      { path: 'filas', element: <QueuesPage /> },
      { path: 'pendencias', element: <PendenciesPage /> },
      { path: 'torrents', element: <TorrentsPage /> },
      { path: 'tdarr', element: <TdarrPage /> },
      { path: 'sonarr', element: <SeriesLibraryPage /> },
      // Static segments rank above the :seriesId param, as with /mangas/*.
      { path: 'sonarr/calendario', element: <CalendarPage /> },
      { path: 'sonarr/adicionar', element: <AddSeriesPage /> },
      { path: 'sonarr/faltantes', element: <MissingEpisodesPage /> },
      { path: 'sonarr/importar', element: <ManualImportPage /> },
      { path: 'sonarr/traducoes', element: <TranslationsPage /> },
      { path: 'sonarr/:seriesId', element: <SeriesDetailPage /> },
      { path: 'anime/temporadas', element: <AnimeSeasonPage /> },
      { path: 'anime-rss/rss', element: <RSSQueryPage /> },
      { path: 'anime-rss/admin', element: <AnimeRssAdminPage /> },
      { path: 'mangas/admin', element: <MangasAdminPage /> },
      { path: 'mangas/list', element: <MangasListPage /> },
      { path: 'mangas/sugestoes', element: <SuggestionsPage /> },
      // Fixed /mangas/* paths win over the param: React Router ranks static segments first.
      { path: 'mangas/:idManga', element: <MangaDetailPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
