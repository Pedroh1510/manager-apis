import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SeriesDetailPage } from './SeriesDetailPage'
import * as api from '../services/api'
import type { EpisodeDetail, EpisodeState, SeriesDetail } from '../services/types'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchSeriesDetail: vi.fn(),
  fetchSeriesQueue: vi.fn(),
  fetchLanguageMode: vi.fn().mockResolvedValue({ mode: 'subtitled', warning: null, canRetry: false }),
}))

const episode = (episodeNumber: number, state: EpisodeState): EpisodeDetail => ({
  id: 10 + episodeNumber, episodeNumber, title: `E${episodeNumber}`, airDateUtc: null, state, file: null, monitored: true,
})

const wire: SeriesDetail = {
  id: 1, tvdbId: null, imdbId: null, title: 'The Wire', alternateTitles: [], year: 2002, status: 'ended', network: 'HBO', overview: '', sizeOnDisk: 0, episodeFileCount: 1, episodeCount: 5,
  seasons: [
    { seasonNumber: 2, monitored: true, episodeFileCount: 1, episodeCount: 5, episodes: [episode(1, 'missing'), episode(2, 'missing'), episode(3, 'missing'), episode(4, 'downloaded'), episode(5, 'missing')] },
    { seasonNumber: 1, monitored: true, episodeFileCount: 0, episodeCount: 1, episodes: [{ ...episode(1, 'missing'), id: 99 }] },
  ],
}

const rowOf = (code: string) => within(screen.getByText(code).closest('tr') as HTMLElement)

async function renderDetail() {
  renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/1', path: '/sonarr/:seriesId' })
  await screen.findByRole('heading', { level: 1, name: 'The Wire' })
}

beforeEach(() => {
  vi.mocked(api.fetchSeriesDetail).mockReset().mockResolvedValue(wire)
  vi.mocked(api.fetchSeriesQueue).mockReset().mockResolvedValue([
    { episodeId: 11, state: 'downloading', progress: 62 },
    { episodeId: 12, state: 'queued', progress: 0 },
    { episodeId: 13, state: 'importing', progress: 100 },
    { episodeId: 14, state: 'downloading', progress: 5 },
  ])
})

describe('series downloads', () => {
  it('shows the download in place of the episode state, an upgrade included', async () => {
    await renderDetail()
    expect(await rowOf('S02E01').findByText('Baixando 62%')).toBeInTheDocument()
    expect(rowOf('S02E01').queryByText('Faltando')).not.toBeInTheDocument()
    expect(rowOf('S02E02').getByText('Na fila')).toBeInTheDocument()
    expect(rowOf('S02E03').getByText('Importando')).toBeInTheDocument()
    expect(rowOf('S02E04').getByText('Baixando 5%')).toBeInTheDocument()
    expect(rowOf('S02E05').getByText('Faltando')).toBeInTheDocument()
  })

  it('disables both searches of a queued episode, with the reason, and no other', async () => {
    await renderDetail()
    await screen.findByText('Baixando 62%')
    for (const name of ['Buscar S02E01', 'Busca interativa S02E01']) {
      const button = screen.getByRole('button', { name })
      expect(button).toBeDisabled()
      expect(button).toHaveAttribute('title', `${name}: já está baixando`)
    }
    for (const name of ['Buscar S02E05', 'Busca interativa S02E05', 'Buscar Temporada 2', 'Busca interativa Temporada 2']) {
      expect(screen.getByRole('button', { name })).toBeEnabled()
    }
  })

  it('counts the downloads in the header of each season, open or closed', async () => {
    await renderDetail()
    expect(await screen.findByText('4 baixando')).toBeInTheDocument()
    expect(screen.getAllByText(/^\d+ baixando$/)).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /^Temporada 2/ }))
    expect(screen.getByText('4 baixando')).toBeInTheDocument()
  })

  it('keeps the page as before when the queue fails', async () => {
    vi.mocked(api.fetchSeriesQueue).mockRejectedValue(new Error('502'))
    await renderDetail()
    expect(rowOf('S02E01').getByText('Faltando')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Buscar S02E01' })).toBeEnabled()
  })
})
