import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NyaaNamesSection } from './NyaaNamesSection'
import * as api from '../services/api'
import * as sonarrApi from '../../sonarr/services/api'
import type { EpisodeDetail, EpisodeState, SeriesDetail } from '../../sonarr/services/types'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api')
vi.mock('../../sonarr/services/api')

const JAPANESE = 'Hitozuma no Kuchibiru wa Kan Chuuhai no Aji ga Shite'
const SAVED = { id: 5, name: JAPANESE, tvdbId: 123, seriesTitle: 'Chuhai Lips' }

const episode = (id: number, state: EpisodeState, monitored = true): EpisodeDetail => ({
  id, episodeNumber: id, title: `E${id}`, airDateUtc: null, state, monitored, file: null,
})
const season = (seasonNumber: number, episodes: EpisodeDetail[]) => ({ seasonNumber, monitored: true, episodeFileCount: 0, episodeCount: episodes.length, episodes })

const chuhai: SeriesDetail = {
  id: 217, tvdbId: 123, imdbId: null, title: 'Chuhai Lips', alternateTitles: [], year: 2026, status: 'ended', network: '', overview: '', sizeOnDisk: 0, episodeFileCount: 0, episodeCount: 0,
  seasons: [
    season(2, [episode(21, 'missing'), episode(22, 'unaired'), episode(23, 'tba')]),
    season(1, [episode(11, 'downloaded'), episode(12, 'missing'), episode(13, 'missing', false)]),
  ],
}

const httpError = (status: number, message: string | string[]) => ({ isAxiosError: true, response: { status, data: { statusCode: status, error: 'x', message } }, message: 'x' })

const input = () => screen.getByRole('textbox', { name: 'Nome como aparece no Nyaa' })
const type = (value: string) => fireEvent.change(input(), { target: { value } })
const button = (name: string) => screen.getByRole('button', { name })

async function previewName(value = JAPANESE) {
  type(value)
  fireEvent.click(button('Ver prévia'))
  await screen.findByRole('button', { name: 'Salvar nome' })
}

async function saveName() {
  await previewName()
  fireEvent.click(button('Salvar nome'))
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.fetchNyaaNames).mockResolvedValue([])
  vi.mocked(api.previewNyaaName).mockResolvedValue({ total: 8, examples: [`[WF] ${JAPANESE} - 01`, `[WF] ${JAPANESE} - 02`] })
  vi.mocked(api.createNyaaName).mockResolvedValue(SAVED)
  vi.mocked(api.deleteNyaaName).mockResolvedValue()
  vi.mocked(sonarrApi.searchEpisodes).mockResolvedValue()
})

describe('NyaaNamesSection list', () => {
  it('shows the spinner, then the names of the open series', async () => {
    vi.mocked(api.fetchNyaaNames).mockResolvedValue([SAVED])
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    expect(screen.getByRole('heading', { name: 'Nomes no Nyaa' })).toBeInTheDocument()
    expect(screen.getByText('Carregando nomes…')).toBeInTheDocument()
    expect(await screen.findByText(JAPANESE)).toBeInTheDocument()
    expect(screen.queryByText('Carregando nomes…')).not.toBeInTheDocument()
    expect(api.fetchNyaaNames).toHaveBeenCalledWith(123)
  })

  it('says when the series has no name', async () => {
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    expect(await screen.findByText('Nenhum nome salvo para esta série')).toBeInTheDocument()
  })

  it('shows why the list failed', async () => {
    vi.mocked(api.fetchNyaaNames).mockRejectedValue(new Error('Network Error'))
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    expect(await screen.findByText(/Network Error/)).toBeInTheDocument()
    expect(screen.queryByText('Nenhum nome salvo para esta série')).not.toBeInTheDocument()
  })

  it('without the TheTVDB id explains it and asks nothing', () => {
    renderWithProviders(<NyaaNamesSection series={{ ...chuhai, tvdbId: null }} />)
    expect(screen.getByText(/não informou o id do TheTVDB/)).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(api.fetchNyaaNames).not.toHaveBeenCalled()
  })
})

describe('NyaaNamesSection preview', () => {
  it('needs a letter or a number', () => {
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    expect(button('Ver prévia')).toBeDisabled()
    type(' -!- ')
    expect(button('Ver prévia')).toBeDisabled()
    type('葬送')
    expect(button('Ver prévia')).toBeEnabled()
  })

  it('shows the total and the examples, and only then allows saving', async () => {
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    type(`  ${JAPANESE} `)
    expect(screen.queryByRole('button', { name: 'Salvar nome' })).not.toBeInTheDocument()
    fireEvent.click(button('Ver prévia'))
    expect(await screen.findByText('8 lançamentos com este nome')).toBeInTheDocument()
    expect(screen.getByText(`[WF] ${JAPANESE} - 02`)).toBeInTheDocument()
    expect(button('Salvar nome')).toBeEnabled()
    expect(api.previewNyaaName).toHaveBeenCalledWith(JAPANESE)
    expect(api.createNyaaName).not.toHaveBeenCalled()
  })

  it('uses the singular for one release', async () => {
    vi.mocked(api.previewNyaaName).mockResolvedValue({ total: 1, examples: ['[WF] x - 01'] })
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    await previewName()
    expect(screen.getByText('1 lançamento com este nome')).toBeInTheDocument()
  })

  it('warns about zero releases', async () => {
    vi.mocked(api.previewNyaaName).mockResolvedValue({ total: 0, examples: [] })
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    await previewName()
    expect(screen.getByText(/Nenhum lançamento com este nome/)).toBeInTheDocument()
  })

  it('goes away when the name changes', async () => {
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    await previewName()
    type('Outro nome')
    expect(screen.queryByText('8 lançamentos com este nome')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar nome' })).not.toBeInTheDocument()
  })

  it('shows why it failed', async () => {
    vi.mocked(api.previewNyaaName).mockRejectedValue(httpError(400, ['name must have a letter']))
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    type('x')
    fireEvent.click(button('Ver prévia'))
    expect(await screen.findByText(/name must have a letter/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Salvar nome' })).not.toBeInTheDocument()
  })
})

describe('NyaaNamesSection save', () => {
  it('sends the open series, refreshes the list and clears the field', async () => {
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    await screen.findByText('Nenhum nome salvo para esta série')
    vi.mocked(api.fetchNyaaNames).mockResolvedValue([SAVED])
    await saveName()
    expect(await screen.findByText(JAPANESE)).toBeInTheDocument()
    expect(api.createNyaaName).toHaveBeenCalledWith({ name: JAPANESE, tvdbId: 123, seriesTitle: 'Chuhai Lips' })
    expect(input()).toHaveValue('')
    expect(screen.queryByText('8 lançamentos com este nome')).not.toBeInTheDocument()
  })

  it('on a conflict says whose name it is and keeps the field', async () => {
    vi.mocked(api.createNyaaName).mockRejectedValue(httpError(409, `Name "${JAPANESE}" already exists for Foo (tvdbId 10)`))
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    await saveName()
    expect(await screen.findByText(/Este nome já é da série Foo\./)).toBeInTheDocument()
    expect(input()).toHaveValue(JAPANESE)
    expect(screen.queryByRole('button', { name: 'Buscar faltantes desta série' })).not.toBeInTheDocument()
  })
})

describe('NyaaNamesSection missing search', () => {
  it('offers it only after saving, and never searches by itself', async () => {
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    await previewName()
    expect(screen.queryByRole('button', { name: 'Buscar faltantes desta série' })).not.toBeInTheDocument()
    fireEvent.click(button('Salvar nome'))
    expect(await screen.findByRole('button', { name: 'Buscar faltantes desta série' })).toBeEnabled()
    expect(sonarrApi.searchEpisodes).not.toHaveBeenCalled()
  })

  it('searches only the monitored missing episodes, then goes away', async () => {
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    await saveName()
    fireEvent.click(await screen.findByRole('button', { name: 'Buscar faltantes desta série' }))
    expect(await screen.findByText('Busca enviada')).toBeInTheDocument()
    expect(sonarrApi.searchEpisodes).toHaveBeenCalledWith([21, 12])
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Buscar faltantes desta série' })).not.toBeInTheDocument())
  })

  it('stays for a retry when Sonarr refuses', async () => {
    vi.mocked(sonarrApi.searchEpisodes).mockRejectedValue(httpError(502, 'Sonarr indisponível'))
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    await saveName()
    fireEvent.click(await screen.findByRole('button', { name: 'Buscar faltantes desta série' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(button('Buscar faltantes desta série')).toBeEnabled()
  })

  it('without missing episodes says so instead', async () => {
    renderWithProviders(<NyaaNamesSection series={{ ...chuhai, seasons: [season(1, [episode(11, 'downloaded')])] }} />)
    await saveName()
    expect(await screen.findByText(/não tem episódio faltando/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Buscar faltantes desta série' })).not.toBeInTheDocument()
  })
})

describe('NyaaNamesSection delete', () => {
  const askDelete = async () => {
    vi.mocked(api.fetchNyaaNames).mockResolvedValue([SAVED])
    renderWithProviders(<NyaaNamesSection series={chuhai} />)
    fireEvent.click(await screen.findByRole('button', { name: `Apagar ${JAPANESE}` }))
    return within(screen.getByRole('dialog', { name: 'Apagar nome' }))
  }

  it('asks first, and cancelling deletes nothing', async () => {
    const dialog = await askDelete()
    fireEvent.click(dialog.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.deleteNyaaName).not.toHaveBeenCalled()
  })

  it('deletes and refreshes the list', async () => {
    const dialog = await askDelete()
    vi.mocked(api.fetchNyaaNames).mockResolvedValue([])
    fireEvent.click(dialog.getByRole('button', { name: 'Apagar' }))
    expect(await screen.findByText('Nenhum nome salvo para esta série')).toBeInTheDocument()
    expect(api.deleteNyaaName).toHaveBeenCalledWith(5)
  })

  it('shows the error, and still refreshes because the name may be gone', async () => {
    vi.mocked(api.deleteNyaaName).mockRejectedValue(httpError(404, 'Nyaa name 5 not found'))
    const dialog = await askDelete()
    vi.mocked(api.fetchNyaaNames).mockResolvedValue([])
    fireEvent.click(dialog.getByRole('button', { name: 'Apagar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nyaa name 5 not found')
    expect(await screen.findByText('Nenhum nome salvo para esta série')).toBeInTheDocument()
  })
})
