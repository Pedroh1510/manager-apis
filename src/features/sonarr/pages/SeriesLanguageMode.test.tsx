import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SeriesDetailPage } from './SeriesDetailPage'
import * as api from '../services/api'
import type { SeriesDetail, SeriesLanguageMode } from '../services/types'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchSeriesDetail: vi.fn(),
  fetchSeriesQueue: vi.fn().mockResolvedValue([]),
  fetchLanguageMode: vi.fn(),
  setLanguageMode: vi.fn(),
}))
vi.mock('../../server-config/services/api')

const NAME = 'Modo de idioma'
const NOT_MARKED = 'A série ainda não está marcada para tradução no Lingarr'
const HALF_SAVED = 'O perfil no Sonarr já mudou para "Any · EN + tradução", mas o Lingarr não foi atualizado: timeout'

const wire: SeriesDetail = {
  id: 1, tvdbId: null, imdbId: null, title: 'The Wire', alternateTitles: [], year: 2002, status: 'ended', network: 'HBO', overview: '', sizeOnDisk: 0,
  episodeFileCount: 0, episodeCount: 0, seasons: [],
}
const inMode = (mode: SeriesLanguageMode['mode']): SeriesLanguageMode => ({ mode, warning: null, canRetry: false })
const httpError = (status: number, error: string) => ({ isAxiosError: true, response: { status, data: { error } }, message: 'x' })
const renderDetail = () => renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/1', path: '/sonarr/:seriesId' })
const findSelect = () => screen.findByRole('combobox', { name: NAME })
const choose = async (value: string) => fireEvent.change(await findSelect(), { target: { value } })

beforeEach(() => {
  vi.mocked(api.fetchSeriesDetail).mockReset().mockResolvedValue(wire)
  vi.mocked(api.fetchLanguageMode).mockReset().mockResolvedValue(inMode('subtitled'))
  vi.mocked(api.setLanguageMode).mockReset()
})

describe('series language mode', () => {
  it('shows the current mode among the three, in place of the translate switch', async () => {
    vi.mocked(api.fetchLanguageMode).mockResolvedValue(inMode('dubbed'))
    renderDetail()
    expect(await findSelect()).toHaveDisplayValue('Dublado pt-BR')
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Legenda pt-BR', 'Legenda EN + tradução', 'Dublado pt-BR'])
    expect(screen.queryByText('Traduzir pt-BR')).not.toBeInTheDocument()
    expect(api.fetchLanguageMode).toHaveBeenCalledWith(1)
  })

  it('changes the mode, disabled while saving', async () => {
    let save!: (saved: SeriesLanguageMode) => void
    vi.mocked(api.setLanguageMode).mockReturnValue(new Promise((resolve) => { save = resolve }))
    renderDetail()
    await choose('translated')

    await waitFor(() => expect(screen.getByRole('combobox', { name: NAME })).toBeDisabled())
    expect(screen.getByRole('combobox', { name: NAME })).toHaveDisplayValue('Legenda EN + tradução')
    expect(api.setLanguageMode).toHaveBeenCalledWith(1, 'translated')
    save(inMode('translated'))
    expect(await screen.findByRole('status')).toHaveTextContent('Modo de idioma: Legenda EN + tradução')
    expect(screen.getByRole('combobox', { name: NAME })).toBeEnabled()
    expect(screen.getByRole('combobox', { name: NAME })).toHaveDisplayValue('Legenda EN + tradução')
  })

  it('a failed change shows the error and goes back to the mode the server reports', async () => {
    vi.mocked(api.setLanguageMode).mockRejectedValue(httpError(502, 'Sonarr indisponível'))
    renderDetail()
    await choose('dubbed')
    expect(await screen.findByRole('alert')).toHaveTextContent('Sonarr indisponível')
    await waitFor(() => expect(screen.getByRole('combobox', { name: NAME })).toBeEnabled())
    expect(screen.getByRole('combobox', { name: NAME })).toHaveDisplayValue('Legenda pt-BR')
  })

  it('a half saved change shows the error and the real state, and can be retried', async () => {
    vi.mocked(api.setLanguageMode).mockRejectedValueOnce(httpError(502, HALF_SAVED)).mockResolvedValueOnce(inMode('translated'))
    renderDetail()
    await findSelect()
    vi.mocked(api.fetchLanguageMode).mockResolvedValue({ mode: 'translated', warning: NOT_MARKED, canRetry: true })
    await choose('translated')
    expect(await screen.findByRole('alert')).toHaveTextContent(HALF_SAVED)
    expect(await screen.findByText(NOT_MARKED)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: NAME })).toHaveDisplayValue('Legenda EN + tradução')

    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    await waitFor(() => expect(screen.queryByText(NOT_MARKED)).not.toBeInTheDocument())
    expect(api.setLanguageMode).toHaveBeenLastCalledWith(1, 'translated')
  })

  it('shows the lingarr warning without offering a useless retry', async () => {
    const warning = 'Lingarr não configurado (LINGARR_URL ausente): a legenda em inglês não será traduzida'
    vi.mocked(api.fetchLanguageMode).mockResolvedValue({ mode: 'translated', warning, canRetry: false })
    renderDetail()
    expect(await screen.findByText(warning)).toBeInTheDocument()
    expect(await findSelect()).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument()
  })

  it('a profile outside the modes shows why and cannot be changed here', async () => {
    const warning = 'O perfil "SD" do Sonarr não tem modo de idioma: troque o perfil da série no Sonarr'
    vi.mocked(api.fetchLanguageMode).mockResolvedValue({ mode: null, warning, canRetry: false })
    renderDetail()
    expect(await screen.findByText(warning)).toBeInTheDocument()
    expect(await findSelect()).toBeDisabled()
    expect(await findSelect()).toHaveDisplayValue('Desconhecido')
  })

  it('a failed read toasts the error and never shows a made-up mode', async () => {
    vi.mocked(api.fetchLanguageMode).mockRejectedValue(httpError(502, 'Sonarr indisponível'))
    renderDetail()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sonarr indisponível')
    expect(screen.queryByRole('combobox', { name: NAME })).not.toBeInTheDocument()
    expect(screen.getByText('Modo de idioma: desconhecido')).toBeInTheDocument()
  })
})
