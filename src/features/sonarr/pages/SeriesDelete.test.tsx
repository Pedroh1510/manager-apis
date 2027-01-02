import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SeriesDetailPage } from './SeriesDetailPage'
import * as api from '../services/api'
import type { EpisodeDetail, SeriesDetail } from '../services/types'
import { createTestQueryClient, renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchSeriesDetail: vi.fn(),
  fetchSeriesQueue: vi.fn().mockResolvedValue([]),
  fetchLanguageMode: vi.fn().mockResolvedValue({ mode: 'subtitled', warning: null, canRetry: false }),
  deleteEpisodeFile: vi.fn(),
  deleteSeasonFiles: vi.fn(),
  deleteSeries: vi.fn(),
}))

const GIB = 1024 ** 3
const episode = (id: number, episodeNumber: number, file: EpisodeDetail['file']): EpisodeDetail => ({
  id, episodeNumber, title: `E${id}`, airDateUtc: null, state: file ? 'downloaded' : 'missing', monitored: true, file,
})
const wire: SeriesDetail = {
  id: 1, tvdbId: null, imdbId: null, title: 'The Wire', alternateTitles: [], year: 2002, status: 'ended', network: 'HBO', overview: '', sizeOnDisk: 3 * GIB, episodeFileCount: 2, episodeCount: 4,
  seasons: [
    { seasonNumber: 2, monitored: true, episodeFileCount: 2, episodeCount: 3, episodes: [episode(21, 1, { id: 601, size: GIB }), episode(22, 2, { id: 602, size: 2 * GIB }), episode(23, 3, null)] },
    { seasonNumber: 1, monitored: true, episodeFileCount: 0, episodeCount: 1, episodes: [episode(11, 1, null)] },
  ],
}
const empty: SeriesDetail = { ...wire, sizeOnDisk: 0, seasons: [wire.seasons[1]] }

const httpError = (error: string) => ({ isAxiosError: true, response: { status: 502, data: { error } }, message: 'x' })
const button = (name: string) => screen.getByRole('button', { name })
const dialog = () => screen.getByRole('dialog')
const confirm = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Apagar' }))

async function renderPage(series = wire, history: string[] = []) {
  vi.mocked(api.fetchSeriesDetail).mockResolvedValue(series)
  const queryClient = createTestQueryClient()
  queryClient.setQueryData(['sonarr', 'series'], [{ id: 1 }, { id: 2 }])
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/1', path: '/sonarr/:seriesId', queryClient, history })
  await screen.findByRole('heading', { level: 1, name: 'The Wire' })
  return { queryClient, invalidatedKeys: () => invalidate.mock.calls.map(([filters]) => filters?.queryKey) }
}

beforeEach(() => {
  vi.mocked(api.fetchSeriesDetail).mockReset()
  for (const fn of [api.deleteEpisodeFile, api.deleteSeasonFiles, api.deleteSeries]) vi.mocked(fn).mockReset().mockResolvedValue()
})

describe('delete from disk', () => {
  it('offers delete only where there is a file, except for the series', async () => {
    await renderPage()
    expect(button('Apagar S02E01')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apagar S02E03' })).not.toBeInTheDocument()
    expect(button('Apagar Temporada 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Apagar Temporada 1' })).not.toBeInTheDocument()
    expect(button('Apagar série')).toBeInTheDocument()
  })

  it('episode dialog shows name, count, size and Lixeira, with "Baixar de novo" unchecked', async () => {
    await renderPage()
    fireEvent.click(button('Apagar S02E01'))
    expect(dialog()).toHaveTextContent('Apagar The Wire S02E01?')
    expect(dialog()).toHaveTextContent('1 episódio com arquivo, 1.0 GB')
    expect(dialog()).toHaveTextContent('Lixeira por 7 dias')
    expect(screen.getByRole('checkbox', { name: 'Baixar de novo' })).not.toBeChecked()
    expect(api.deleteEpisodeFile).not.toHaveBeenCalled()

    confirm()
    await waitFor(() => expect(api.deleteEpisodeFile).toHaveBeenCalledWith(21, false))
    expect(await screen.findByRole('status')).toHaveTextContent('The Wire S02E01: arquivos na Lixeira por 7 dias')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('"Baixar de novo" keeps the season monitored', async () => {
    await renderPage()
    fireEvent.click(button('Apagar Temporada 2'))
    expect(dialog()).toHaveTextContent('Apagar The Wire Temporada 2?')
    expect(dialog()).toHaveTextContent('2 episódios com arquivo, 3.0 GB')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Baixar de novo' }))
    confirm()
    await waitFor(() => expect(api.deleteSeasonFiles).toHaveBeenCalledWith(1, 2, true))
  })

  it('cancel deletes nothing and the next dialog starts unchecked', async () => {
    await renderPage()
    fireEvent.click(button('Apagar S02E01'))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Baixar de novo' }))
    fireEvent.click(button('Cancelar'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(button('Apagar S02E02'))
    expect(screen.getByRole('checkbox', { name: 'Baixar de novo' })).not.toBeChecked()
    expect(api.deleteEpisodeFile).not.toHaveBeenCalled()
  })

  it('refreshes the series, library, missing list, calendar and subtitles', async () => {
    const { invalidatedKeys } = await renderPage()
    fireEvent.click(button('Apagar S02E01'))
    confirm()
    await waitFor(() => expect(invalidatedKeys()).toEqual([['sonarr', 'series'], ['sonarr', 'missing'], ['sonarr', 'calendar'], ['episode-subtitles', 1]]))
    await waitFor(() => expect(api.fetchSeriesDetail).toHaveBeenCalledTimes(2))
  })

  it('an episode deletion stays on the page', async () => {
    await renderPage(wire, ['/sonarr?q=wire'])
    fireEvent.click(button('Apagar S02E01'))
    confirm()
    expect(await screen.findByRole('status')).toHaveTextContent('Lixeira')
    expect(screen.getByTestId('location')).toHaveTextContent('/sonarr/1')
  })

  it('disables every delete button while one deletion runs', async () => {
    let finish!: () => void
    vi.mocked(api.deleteSeasonFiles).mockReturnValue(new Promise<void>((resolve) => { finish = resolve }))
    await renderPage()
    fireEvent.click(button('Apagar Temporada 2'))
    confirm()
    await waitFor(() => expect(button('Apagar Temporada 2')).toBeDisabled())
    expect(button('Apagar S02E01')).toBeDisabled()
    expect(button('Apagar série')).toBeDisabled()
    finish()
    await waitFor(() => expect(button('Apagar Temporada 2')).toBeEnabled())
  })

  it('a failure shows the error and still refreshes, since files may be gone', async () => {
    vi.mocked(api.deleteEpisodeFile).mockRejectedValue(httpError('arquivos apagados, mas os episódios continuam monitorados: x'))
    await renderPage()
    fireEvent.click(button('Apagar S02E01'))
    confirm()
    expect(await screen.findByRole('alert')).toHaveTextContent('arquivos apagados, mas os episódios continuam monitorados: x')
    await waitFor(() => expect(api.fetchSeriesDetail).toHaveBeenCalledTimes(2))
  })
})

describe('delete series', () => {
  it('has no checkbox, then goes to the library with a toast', async () => {
    const { invalidatedKeys } = await renderPage()
    fireEvent.click(button('Apagar série'))
    expect(dialog()).toHaveTextContent('Apagar The Wire?')
    expect(dialog()).toHaveTextContent('2 episódios com arquivo, 3.0 GB')
    expect(dialog()).toHaveTextContent('Lixeira por 7 dias')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()

    confirm()
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/sonarr$/))
    expect(api.deleteSeries).toHaveBeenCalledWith(1)
    expect(await screen.findByRole('status')).toHaveTextContent('Série The Wire apagada')
    expect(invalidatedKeys()).toContainEqual(['sonarr', 'series'])
    expect(api.fetchSeriesDetail).toHaveBeenCalledTimes(1)
  })

  it('returns to the origin screen with its filters', async () => {
    await renderPage(wire, ['/sonarr?q=wire&status=ended'])
    fireEvent.click(button('Apagar série'))
    confirm()
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/sonarr?q=wire&status=ended'))
  })

  it('drops the series from the cached library and refreshes the season situations', async () => {
    const { queryClient, invalidatedKeys } = await renderPage()
    fireEvent.click(button('Apagar série'))
    confirm()
    await waitFor(() => expect(queryClient.getQueryData(['sonarr', 'series'])).toEqual([{ id: 2 }]))
    await waitFor(() => expect(queryClient.getQueryData(['sonarr', 'series', 1])).toBeUndefined())
    expect(invalidatedKeys()).toContainEqual(['anime', 'sonarr'])
  })

  it('can be deleted without files', async () => {
    await renderPage(empty)
    fireEvent.click(button('Apagar série'))
    expect(dialog()).toHaveTextContent('Nenhum episódio com arquivo')
    confirm()
    await waitFor(() => expect(api.deleteSeries).toHaveBeenCalledWith(1))
  })

  it('stays on the page when it fails', async () => {
    vi.mocked(api.deleteSeries).mockRejectedValue(httpError('Sonarr indisponível'))
    const { queryClient } = await renderPage()
    fireEvent.click(button('Apagar série'))
    confirm()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sonarr indisponível')
    expect(queryClient.getQueryData(['sonarr', 'series'])).toHaveLength(2)
    expect(screen.getByTestId('location')).toHaveTextContent('/sonarr/1')
  })
})
