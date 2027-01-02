import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SeriesDetailPage } from './SeriesDetailPage'
import * as api from '../services/api'
import * as siteApi from '../../animesfhd/services/api'
import type { LinkPreview, SiteBlock, SiteDownload, SiteDownloads } from '../../animesfhd/services/types'
import { fetchServerConfig } from '../../server-config/services/api'
import type { EpisodeDetail, SeriesDetail } from '../services/types'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchSeriesDetail: vi.fn(),
  fetchSeriesQueue: vi.fn().mockResolvedValue([]),
  fetchLanguageMode: vi.fn().mockResolvedValue({ mode: 'dubbed', warning: null, canRetry: false }),
  fetchSeriesSubtitles: vi.fn().mockResolvedValue({ episodes: [], summary: { withPortuguese: 0, total: 0, nothingToTranslate: null }, warnings: [] }),
}))
vi.mock('../../animesfhd/services/api')
vi.mock('../../server-config/services/api')

const CONFIG = { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false, animesfhd: true }
const REASON = 'AnimesFHD recusou o download (HTTP 403, DIRECT_ACCESS)'
const episode = (episodeNumber: number, state: EpisodeDetail['state']): EpisodeDetail => ({
  id: 110 + episodeNumber, episodeNumber, title: `E${episodeNumber}`, airDateUtc: null, state, monitored: true, file: state === 'downloaded' ? { id: 1, size: 1 } : null,
})
const SERIES: SeriesDetail = {
  id: 7, tvdbId: null, imdbId: null, title: 'Duke', alternateTitles: [], year: 2021, status: 'ended', network: '', overview: '', sizeOnDisk: 0, episodeFileCount: 1, episodeCount: 3,
  seasons: [{ seasonNumber: 2, monitored: true, episodeFileCount: 1, episodeCount: 3, episodes: [episode(1, 'missing'), episode(2, 'missing'), episode(3, 'downloaded')] }],
}
const LINK = { entryId: 'afhd:15', name: 'Shinigami Bocchan (Dublado)' }
const PREVIEW: LinkPreview = {
  ...LINK, isDubbed: true,
  matches: [
    { number: 13, siteTitle: 'Episódio 13', episode: { id: 111, seasonNumber: 2, episodeNumber: 1, title: 'A Piscina' } },
    { number: 37, siteTitle: 'Episódio 37', episode: null },
  ],
}
const FREE = { fenixflix: null, animesfhd: null }
const status = (episodeId: number, overrides: Partial<SiteDownload> = {}): SiteDownload => ({ episodeId, state: 'queued', progress: null, message: null, source: 'animesfhd', ...overrides })
const downloads = (...episodes: SiteDownload[]): SiteDownloads => ({ episodes, stopped: null, blocked: FREE })
const httpError = (code: number, error: string) => ({ isAxiosError: true, response: { status: code, data: { error } }, message: 'x' })

const renderDetail = () => renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/7', path: '/sonarr/:seriesId' })
const section = async () => within(await screen.findByRole('region', { name: 'Fonte dublada' }))
const rowOf = async (code: string) => within((await screen.findByText(code)).closest('tr') as HTMLElement)
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }))

beforeEach(() => {
  vi.mocked(fetchServerConfig).mockReset().mockResolvedValue(CONFIG)
  vi.mocked(api.fetchSeriesDetail).mockReset().mockResolvedValue(SERIES)
  vi.mocked(siteApi.fetchSeriesLink).mockReset().mockResolvedValue(LINK)
  vi.mocked(siteApi.fetchSiteDownloads).mockReset().mockResolvedValue(downloads())
  vi.mocked(siteApi.requestDownload).mockReset().mockResolvedValue({ queued: 1 })
  vi.mocked(siteApi.stopDownloads).mockReset().mockResolvedValue()
  vi.mocked(siteApi.searchEntries).mockReset().mockResolvedValue([{ id: 'afhd:15', name: LINK.name, year: '2021', isDubbed: true }, { id: 'afhd:20', name: 'Shinigami Bocchan', year: '', isDubbed: false }])
  vi.mocked(siteApi.fetchLinkPreview).mockReset().mockResolvedValue(PREVIEW)
  vi.mocked(siteApi.saveSeriesLink).mockReset().mockResolvedValue(LINK)
  vi.mocked(siteApi.deleteSeriesLink).mockReset().mockResolvedValue()
})

describe('Série no AnimesFHD', () => {
  it('does not exist when the server has it off', async () => {
    vi.mocked(fetchServerConfig).mockResolvedValue({ ...CONFIG, animesfhd: false })
    renderDetail()
    await screen.findByText('S02E01')
    expect(screen.queryByRole('region', { name: 'Fonte dublada' })).not.toBeInTheDocument()
    expect(siteApi.fetchSeriesLink).not.toHaveBeenCalled()
  })

  it('searches, shows the preview and only then saves', async () => {
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    renderDetail()
    const field = await screen.findByRole('textbox', { name: 'Nome no AnimesFHD' })
    expect(field).toHaveValue('Duke')
    fireEvent.change(field, { target: { value: ' shinigami ' } })
    await click('Buscar no AnimesFHD')
    await click(`Ver prévia de ${LINK.name}`)
    expect(siteApi.searchEntries).toHaveBeenCalledWith('shinigami', { refresh: false })
    const preview = await screen.findByRole('list', { name: 'Prévia dos episódios' })
    expect(within(preview).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['13 → S02E01: A Piscina', '37 → sem episódio na série'])
    expect(siteApi.saveSeriesLink).not.toHaveBeenCalled()
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(LINK)
    await click('Salvar ligação')
    expect(await screen.findByRole('button', { name: 'Baixar todos os faltantes' })).toBeInTheDocument()
    expect(siteApi.saveSeriesLink).toHaveBeenCalledWith(7, 'afhd:15')
  })

  it('warns that only the dubbed entry can be downloaded', async () => {
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    vi.mocked(siteApi.fetchLinkPreview).mockResolvedValue({ ...PREVIEW, isDubbed: false })
    renderDetail()
    await click('Buscar no AnimesFHD')
    await click('Ver prévia de Shinigami Bocchan')
    expect(await screen.findByText(/não é dublada/)).toBeInTheDocument()
  })

  it('says when nothing is found, and why a search failed', async () => {
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    vi.mocked(siteApi.searchEntries).mockResolvedValueOnce([]).mockRejectedValueOnce(httpError(502, 'AnimesFHD respondeu HTTP 500'))
    renderDetail()
    await click('Buscar no AnimesFHD')
    expect(await screen.findByText('Nada encontrado com este nome')).toBeInTheDocument()
    await click('Buscar no AnimesFHD')
    expect(await screen.findByText(/AnimesFHD respondeu HTTP 500/)).toBeInTheDocument()
  })

  it('removes the link after a confirmation', async () => {
    renderDetail()
    expect(await (await section()).findByText(LINK.name)).toBeInTheDocument()
    await click('Remover ligação')
    expect(siteApi.deleteSeriesLink).not.toHaveBeenCalled()
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remover' }))
    expect(await screen.findByRole('textbox', { name: 'Nome no AnimesFHD' })).toBeInTheDocument()
    expect(siteApi.deleteSeriesLink).toHaveBeenCalledWith(7)
  })
})

describe('Baixar sem id do IMDb, só do AnimesFHD', () => {
  it('offers it only for missing episodes of a linked series', async () => {
    renderDetail()
    expect(await screen.findByRole('button', { name: 'Baixar dublado S02E01' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Baixar dublado S02E03' })).not.toBeInTheDocument()
  })

  it('has no button without a link', async () => {
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    renderDetail()
    await screen.findByRole('textbox', { name: 'Nome no AnimesFHD' })
    expect(screen.queryByRole('button', { name: 'Baixar dublado S02E01' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Baixar todos os faltantes' })).not.toBeInTheDocument()
  })

  it('asks for the episode, and the refusal stays on it with a retry', async () => {
    renderDetail()
    await screen.findByRole('button', { name: 'Baixar dublado S02E01' })
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue({ episodes: [status(111, { state: 'refused', message: REASON })], stopped: { reason: REASON, remaining: 0 }, blocked: FREE })
    await click('Baixar dublado S02E01')
    expect(await (await rowOf('S02E01')).findByText('AnimesFHD recusou o download')).toBeInTheDocument()
    expect(siteApi.requestDownload).toHaveBeenLastCalledWith(7, { episodeId: 111 })
    await click('Tentar de novo S02E01')
    await waitFor(() => expect(siteApi.requestDownload).toHaveBeenCalledTimes(2))
  })

  it('shows why the queue stopped and how many were not asked', async () => {
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue({ episodes: [status(111, { state: 'refused', message: REASON })], stopped: { reason: REASON, remaining: 11 }, blocked: FREE })
    renderDetail()
    const text = await (await section()).findByText(/A fila parou/)
    expect(text).toHaveTextContent(`${REASON}. A fila parou: 11 episódios não foram pedidos.`)
  })

  it('follows each stage, and another failure shows its reason', async () => {
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue(downloads(status(111, { state: 'downloading', progress: 42 }), status(112, { state: 'failed', message: 'conversão para MKV falhou' })))
    renderDetail()
    expect(await (await rowOf('S02E01')).findByText('AnimesFHD: baixando 42%')).toBeInTheDocument()
    expect((await rowOf('S02E01')).getByRole('button', { name: 'Baixar dublado S02E01' })).toBeDisabled()
    expect(await (await rowOf('S02E02')).findByText('conversão para MKV falhou')).toBeInTheDocument()
  })

  it('downloads all the missing ones, and can stop', async () => {
    renderDetail()
    await screen.findByRole('button', { name: 'Baixar todos os faltantes' })
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue(downloads(status(111, { state: 'downloading', progress: 0 }), status(112)))
    await click('Baixar todos os faltantes')
    expect(siteApi.requestDownload).toHaveBeenCalledWith(7, { allMissing: true })
    expect(await (await section()).findByText('2 episódios na fila')).toBeInTheDocument()
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue(downloads())
    await click('Parar')
    expect(await screen.findByRole('button', { name: 'Baixar todos os faltantes' })).toBeEnabled()
    expect(siteApi.stopDownloads).toHaveBeenCalledWith(7)
  })

  it('reads the series again when an episode is imported', async () => {
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue(downloads(status(111, { state: 'importing' })))
    const { queryClient } = renderDetail()
    expect(await screen.findByText('AnimesFHD: importando')).toBeInTheDocument()
    const reads = vi.mocked(api.fetchSeriesDetail).mock.calls.length
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue(downloads())
    await queryClient.invalidateQueries({ queryKey: ['animesfhd', 7, 'downloads'] })
    await waitFor(() => expect(vi.mocked(api.fetchSeriesDetail).mock.calls.length).toBeGreaterThan(reads))
  })

  it('shows why a request failed', async () => {
    vi.mocked(siteApi.requestDownload).mockRejectedValue(httpError(409, 'nenhum episódio faltando e monitorado está no AnimesFHD'))
    renderDetail()
    await click('Baixar todos os faltantes')
    expect(await screen.findByText(/nenhum episódio faltando/)).toBeInTheDocument()
  })
})

describe('AnimesFHD block', () => {
  /** 13:55 in Brasília. */
  const NOW = Date.parse('2027-01-02T16:55:00Z')
  const REFUSED: SiteBlock = { reason: 'refused', until: '2027-01-02T17:55:00Z', blocksSearch: true }
  const NOTICE = 'AnimesFHD recusou; tente depois de 14:55'
  const blockedBy = (blocked: SiteBlock | null, ...episodes: SiteDownload[]) => vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue({ ...downloads(...episodes), blocked: { fenixflix: null, animesfhd: blocked } })
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: NOW }))
  afterEach(() => void vi.useRealTimers())

  it('a refusal turns every download off and says until when', async () => {
    blockedBy(REFUSED, status(111, { state: 'refused', message: REASON }))
    renderDetail()
    expect(await (await section()).findByText(NOTICE)).toBeInTheDocument()
    for (const name of ['Baixar todos os faltantes', 'Atualizar', 'Tentar de novo S02E01', 'Baixar dublado S02E02']) expect(screen.getByRole('button', { name })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Baixar dublado S02E02' })).toHaveAttribute('title', `Baixar dublado S02E02: ${NOTICE}`)
  })

  it('says the day when the pause ends in another one', async () => {
    blockedBy({ ...REFUSED, until: '2027-01-03T04:10:00Z' })
    renderDetail()
    expect(await (await section()).findByText('AnimesFHD recusou; tente depois de 01:10 de 03/01')).toBeInTheDocument()
  })

  it('the daily limit has its own notice', async () => {
    blockedBy({ reason: 'dailyLimit', until: '2027-01-03T03:00:00Z', blocksSearch: false })
    renderDetail()
    expect(await (await section()).findByText('Teto diário do AnimesFHD atingido')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Baixar todos os faltantes' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled()
  })

  it('the search is off only when the addon refused', async () => {
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    blockedBy({ ...REFUSED, blocksSearch: false })
    const { unmount } = renderDetail()
    await waitFor(() => expect(siteApi.fetchSiteDownloads).toHaveBeenCalled())
    expect(await screen.findByRole('button', { name: 'Buscar no AnimesFHD' })).toBeEnabled()
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument()
    unmount()
    blockedBy(REFUSED)
    renderDetail()
    expect(await (await section()).findByText(NOTICE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Buscar no AnimesFHD' })).toBeDisabled()
  })

  it('a search that is refused shows the pause at once', async () => {
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    vi.mocked(siteApi.searchEntries).mockRejectedValue(httpError(502, 'AnimesFHD recusou o download (HTTP 503)'))
    renderDetail()
    await screen.findByRole('button', { name: 'Buscar no AnimesFHD' })
    blockedBy(REFUSED)
    await click('Buscar no AnimesFHD')
    expect(await screen.findByText(NOTICE)).toBeInTheDocument()
  })

  it('the buttons come back when the pause ends, without a reload', async () => {
    blockedBy({ ...REFUSED, until: new Date(NOW + 10).toISOString() })
    renderDetail()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Baixar todos os faltantes' })).toBeDisabled())
    blockedBy(null)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Baixar todos os faltantes' })).toBeEnabled(), { timeout: 4000 })
  })
})

describe('Atualizar do AnimesFHD', () => {
  it('reads the episode list of the saved entry again', async () => {
    renderDetail()
    await click('Atualizar')
    expect(await screen.findByText('Lista atualizada: 2 episódios no AnimesFHD')).toBeInTheDocument()
    expect(siteApi.fetchLinkPreview).toHaveBeenCalledWith(7, LINK.entryId, { refresh: true })
  })

  it('repeats the search, or the preview when there is one', async () => {
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    renderDetail()
    await click('Buscar no AnimesFHD')
    await screen.findByRole('list', { name: 'Resultados no AnimesFHD' })
    await click('Atualizar')
    await waitFor(() => expect(siteApi.searchEntries).toHaveBeenLastCalledWith('Duke', { refresh: true }))
    await click(`Ver prévia de ${LINK.name}`)
    await screen.findByRole('list', { name: 'Prévia dos episódios' })
    await click('Atualizar')
    await waitFor(() => expect(siteApi.fetchLinkPreview).toHaveBeenLastCalledWith(7, 'afhd:15', { refresh: true }))
    expect(siteApi.searchEntries).toHaveBeenCalledTimes(2)
  })
})

describe('Fonte dublada com id do IMDb', () => {
  const withImdb = (overrides: Partial<SeriesDetail> = {}) => vi.mocked(api.fetchSeriesDetail).mockResolvedValue({ ...SERIES, imdbId: 'tt13971512', ...overrides })
  const FENIX_BLOCK: SiteBlock = { reason: 'refused', until: '2099-01-02T17:55:00Z', blocksSearch: true }
  beforeEach(() => void withImdb())

  it('downloads without a link, which is only an optional reserve', async () => {
    vi.mocked(siteApi.fetchSeriesLink).mockResolvedValue(null)
    renderDetail()
    await click('Baixar dublado S02E01')
    await waitFor(() => expect(siteApi.requestDownload).toHaveBeenCalledWith(7, { episodeId: 111 }))
    expect(screen.getByRole('heading', { name: 'Série no AnimesFHD (reserva, opcional)' })).toBeInTheDocument()
    expect(screen.queryByText(/não informa o id do IMDb/)).not.toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Baixar todos os faltantes' })).toBeEnabled())
  })

  it('shows the source of each episode, and that nobody has one dubbed', async () => {
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue(downloads(status(111, { state: 'downloading', progress: 42, source: 'fenixflix' }), status(112, { state: 'unavailable', message: 'o FenixFlix não tem', source: 'fenixflix' })))
    renderDetail()
    expect(await (await rowOf('S02E01')).findByText('FenixFlix: baixando 42%')).toBeInTheDocument()
    expect(await (await rowOf('S02E02')).findByText('Sem dublado: o FenixFlix não tem')).toBeInTheDocument()
    expect((await section()).getByText('1 episódio na fila')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar de novo S02E02' })).toBeEnabled()
  })

  it('a pause of FenixFlix turns the downloads off; one of AnimesFHD does not', async () => {
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue({ ...downloads(), blocked: { fenixflix: null, animesfhd: FENIX_BLOCK } })
    const { unmount } = renderDetail()
    expect(await (await section()).findByText(/^Ligação sem uso agora: AnimesFHD recusou/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Baixar todos os faltantes' })).toBeEnabled()
    unmount()
    vi.mocked(siteApi.fetchSiteDownloads).mockResolvedValue({ ...downloads(), blocked: { fenixflix: FENIX_BLOCK, animesfhd: null } })
    renderDetail()
    expect(await (await section()).findByText(/^FenixFlix recusou; tente depois de/)).toBeInTheDocument()
    for (const name of ['Baixar todos os faltantes', 'Baixar dublado S02E01']) expect(screen.getByRole('button', { name })).toBeDisabled()
  })

  it('does not offer an episode that is not monitored', async () => {
    withImdb({ seasons: [{ ...SERIES.seasons[0], episodes: [{ ...episode(1, 'missing'), monitored: false }] }] })
    renderDetail()
    const button = await screen.findByRole('button', { name: 'Baixar dublado S02E01' })
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('title', 'Baixar dublado S02E01: episódio não monitorado')
  })
})

describe('Fonte dublada fora do caso comum', () => {
  it('has no button for a special', async () => {
    vi.mocked(api.fetchSeriesDetail).mockResolvedValue({ ...SERIES, imdbId: 'tt13971512', seasons: [{ ...SERIES.seasons[0], seasonNumber: 0 }] })
    renderDetail()
    await screen.findByRole('button', { name: 'Baixar todos os faltantes' })
    expect(await screen.findByText('S00E01')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Baixar dublado/ })).not.toBeInTheDocument()
  })

  it('does not show outside the dubbed mode, and asks nothing', async () => {
    vi.mocked(api.fetchLanguageMode).mockResolvedValueOnce({ mode: 'subtitled', warning: null, canRetry: false })
    renderDetail()
    expect(await screen.findByRole('combobox', { name: 'Modo de idioma' })).toHaveValue('subtitled')
    expect(screen.queryByRole('region', { name: 'Fonte dublada' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Baixar dublado/ })).not.toBeInTheDocument()
    expect(siteApi.fetchSeriesLink).not.toHaveBeenCalled()
    expect(siteApi.fetchSiteDownloads).not.toHaveBeenCalled()
  })

  it('warns when Sonarr has no IMDb id', async () => {
    renderDetail()
    expect(await (await section()).findByText(/não informa o id do IMDb/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Série no AnimesFHD (necessária)' })).toBeInTheDocument()
  })
})
