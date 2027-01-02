import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SeriesDetailPage } from './SeriesDetailPage'
import * as api from '../services/api'
import type { EpisodeDetail, EpisodeSubtitles, SeriesDetail, SeriesSubtitles } from '../services/types'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchSeriesDetail: vi.fn(),
  fetchSeriesQueue: vi.fn().mockResolvedValue([]),
  fetchLanguageMode: vi.fn().mockResolvedValue({ mode: 'translated', warning: null, canRetry: false }),
  setLanguageMode: vi.fn(),
  fetchSeriesSubtitles: vi.fn(),
  translateEpisode: vi.fn(),
}))
vi.mock('../../server-config/services/api')

const episode = (episodeNumber: number, hasFile = true): EpisodeDetail => ({
  id: 30 + episodeNumber, episodeNumber, title: `E${episodeNumber}`, airDateUtc: null, state: hasFile ? 'downloaded' : 'missing', monitored: true,
  file: hasFile ? { id: episodeNumber, size: 1 } : null,
})
const seriesWith = (...episodes: EpisodeDetail[]): SeriesDetail => ({
  id: 1, tvdbId: null, imdbId: null, title: 'Monster Eater', alternateTitles: [], year: 2026, status: 'ended', network: '', overview: '', sizeOnDisk: 0, episodeFileCount: 0, episodeCount: 0,
  seasons: [{ seasonNumber: 1, monitored: true, episodeFileCount: 0, episodeCount: 0, episodes }],
})
const subtitles = (overrides: Partial<EpisodeSubtitles> = {}): EpisodeSubtitles => ({ episodeId: 31, pt: 'none', en: 'embedded', others: [], canTranslate: true, ...overrides })
const answer = (episodes: EpisodeSubtitles[], overrides: Partial<SeriesSubtitles> = {}): SeriesSubtitles => ({
  episodes, summary: { withPortuguese: 3, total: 12, nothingToTranslate: 2 }, warnings: [], ...overrides,
})
const httpError = (status: number, error: string) => ({ isAxiosError: true, response: { status, data: { error } }, message: 'x' })
const renderDetail = () => renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/1', path: '/sonarr/:seriesId' })
const rowOf = async (code: string) => within((await screen.findByText(code)).closest('tr') as HTMLElement)
const button = { name: 'Traduzir S01E01' }

beforeEach(() => {
  vi.mocked(api.fetchSeriesDetail).mockReset().mockResolvedValue(seriesWith(episode(1)))
  vi.mocked(api.fetchSeriesSubtitles).mockReset().mockResolvedValue(answer([subtitles()]))
  vi.mocked(api.translateEpisode).mockReset().mockResolvedValue(undefined)
})

describe('series subtitles', () => {
  it.each([
    ['embedded', 'Embutida'], ['external', 'Externa'], ['translating', 'Traduzindo'], ['queued', 'Na fila'], ['failed', 'Falhou'], ['none', 'Nenhuma'],
  ] as const)('shows pt %s as %s', async (pt, label) => {
    vi.mocked(api.fetchSeriesSubtitles).mockResolvedValue(answer([subtitles({ pt, en: 'external' })]))
    renderDetail()
    const line = await (await rowOf('S01E01')).findByLabelText('Legendas de S01E01')
    await waitFor(() => expect(line).toHaveTextContent(`pt-BR: ${label}en: Externa`))
  })

  it('shows no line for an episode without a file', async () => {
    vi.mocked(api.fetchSeriesDetail).mockResolvedValue(seriesWith(episode(1), episode(2, false)))
    renderDetail()
    expect(await screen.findByLabelText('Legendas de S01E01')).toBeInTheDocument()
    expect(screen.queryByLabelText('Legendas de S01E02')).not.toBeInTheDocument()
  })

  it('does not ask the server when no episode has a file', async () => {
    vi.mocked(api.fetchSeriesDetail).mockResolvedValue(seriesWith(episode(1, false)))
    renderDetail()
    await screen.findByText('S01E01')
    expect(api.fetchSeriesSubtitles).not.toHaveBeenCalled()
  })

  it('counts the other languages and names them on hover', async () => {
    vi.mocked(api.fetchSeriesSubtitles).mockResolvedValue(answer([subtitles({ others: ['es', 'fr', 'und'] })]))
    renderDetail()
    expect(await screen.findByText('+3 outras')).toHaveAttribute('title', 'espanhol, francês, idioma não informado')
  })

  it('sums up the series', async () => {
    renderDetail()
    expect(await screen.findByText('pt-BR em 3/12 episódios · 2 sem legenda para traduzir')).toBeInTheDocument()
  })

  it('leaves out what cannot be translated in the other language modes', async () => {
    vi.mocked(api.fetchSeriesSubtitles).mockResolvedValue(answer([subtitles()], { summary: { withPortuguese: 3, total: 12, nothingToTranslate: null } }))
    renderDetail()
    expect(await screen.findByText('pt-BR em 3/12 episódios')).toBeInTheDocument()
  })

  it('shows the warning together with what was read', async () => {
    vi.mocked(api.fetchSeriesSubtitles).mockResolvedValue(answer([subtitles({ pt: 'external', canTranslate: false })], { warnings: ['Lingarr indisponível'] }))
    renderDetail()
    expect(await screen.findByText('Lingarr indisponível')).toBeInTheDocument()
    expect(screen.getByLabelText('Legendas de S01E01')).toHaveTextContent('pt-BR: Externa')
  })

  it('keeps the page when the subtitles cannot be read', async () => {
    vi.mocked(api.fetchSeriesSubtitles).mockRejectedValue(httpError(502, 'Sonarr indisponível'))
    renderDetail()
    expect(await screen.findByText('Legendas não lidas: Sonarr indisponível')).toBeInTheDocument()
    expect(screen.getByText('S01E01')).toBeInTheDocument()
  })
})

describe('translate button', () => {
  it('asks for that episode only, and the line becomes queued without reading again', async () => {
    renderDetail()
    fireEvent.click(await screen.findByRole('button', button))
    await waitFor(() => expect(screen.getByLabelText('Legendas de S01E01')).toHaveTextContent('pt-BR: Na fila'))
    expect(screen.queryByRole('button', button)).not.toBeInTheDocument()
    expect(vi.mocked(api.translateEpisode).mock.calls).toEqual([[1, 31]])
    expect(api.fetchSeriesSubtitles).toHaveBeenCalledTimes(1)
  })

  it('is disabled while the request is on its way', async () => {
    vi.mocked(api.translateEpisode).mockReturnValue(new Promise(() => {}))
    renderDetail()
    fireEvent.click(await screen.findByRole('button', button))
    await waitFor(() => expect(screen.getByRole('button', button)).toBeDisabled())
  })

  it('shows a failure on the line and can be tried again', async () => {
    vi.mocked(api.translateEpisode).mockRejectedValueOnce(httpError(502, 'Lingarr fora'))
    renderDetail()
    fireEvent.click(await screen.findByRole('button', button))
    expect(await (await rowOf('S01E01')).findByRole('alert')).toHaveTextContent('Lingarr fora')
    expect(screen.getByLabelText('Legendas de S01E01')).toHaveTextContent('pt-BR: Nenhuma')
    fireEvent.click(screen.getByRole('button', button))
    await waitFor(() => expect(screen.getByLabelText('Legendas de S01E01')).toHaveTextContent('pt-BR: Na fila'))
    expect(screen.queryByText('Lingarr fora')).not.toBeInTheDocument()
  })

  it('is missing when the server says the episode cannot be translated', async () => {
    vi.mocked(api.fetchSeriesSubtitles).mockResolvedValue(answer([subtitles({ canTranslate: false })]))
    renderDetail()
    await screen.findByLabelText('Legendas de S01E01')
    expect(screen.queryByRole('button', button)).not.toBeInTheDocument()
  })

  it('follows a change of the language mode', async () => {
    vi.mocked(api.fetchSeriesSubtitles).mockResolvedValueOnce(answer([subtitles({ canTranslate: false })]))
    vi.mocked(api.setLanguageMode).mockResolvedValue({ mode: 'translated', warning: null, canRetry: false })
    renderDetail()
    await screen.findByLabelText('Legendas de S01E01')
    fireEvent.change(await screen.findByRole('combobox', { name: 'Modo de idioma' }), { target: { value: 'subtitled' } })
    expect(await screen.findByRole('button', button)).toBeInTheDocument()
  })
})
