import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueuesPage } from './QueuesPage'
import * as queuesApi from '../services/api'
import * as siteApi from '../../animesfhd/services/api'
import type { DownloadsOverview, OverviewItem, SourceState } from '../../animesfhd/services/types'
import { fetchServerConfig } from '../../server-config/services/api'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api')
vi.mock('../../animesfhd/services/api')
vi.mock('../../server-config/services/api')

const CONFIG = { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false, animesfhd: true }
const REASON = 'AnimesFHD recusou o download (HTTP 403)'
const item = (episodeId: number, overrides: Partial<OverviewItem> = {}): OverviewItem => ({
  seriesId: 7, seriesTitle: 'Duke', episodeId, episode: { seasonNumber: 2, episodeNumber: episodeId - 100, title: `Título ${episodeId}` }, state: 'queued', progress: null, message: null, source: 'fenixflix', ...overrides,
})
const source = (overrides: Partial<SourceState> = {}): SourceState => ({ source: 'fenixflix', state: 'normal', until: null, reason: null, daily: { used: 12, limit: 50 }, ...overrides })
const overview = (overrides: Partial<DownloadsOverview> = {}): DownloadsOverview => ({
  sources: [source(), source({ source: 'animesfhd', daily: { used: 3, limit: 50 } })], items: [], stoppedSeries: [], ...overrides,
})
const answer = (overrides: Partial<DownloadsOverview> = {}) => vi.mocked(siteApi.fetchDownloadsOverview).mockResolvedValue(overview(overrides))
const open = () => renderWithProviders(<QueuesPage />, { route: '/filas?api=animesfhd' })
const rowOf = async (code: string) => within((await screen.findByText(code)).closest('tr') as HTMLElement)

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(fetchServerConfig).mockResolvedValue(CONFIG)
  vi.mocked(queuesApi.fetchMangasQueuesSummary).mockResolvedValue([])
  vi.mocked(queuesApi.fetchRssQueuesSummary).mockResolvedValue([])
  vi.mocked(siteApi.stopDownloads).mockResolvedValue()
  answer()
})
afterEach(() => void vi.useRealTimers())

describe('QueuesPage Dublados tab', () => {
  it('opens from the tab list, without a bull-board', async () => {
    renderWithProviders(<QueuesPage />, { route: '/filas' })
    fireEvent.click(await screen.findByRole('tab', { name: 'Dublados' }))
    expect(screen.getByTestId('location')).toHaveTextContent('/filas?api=animesfhd')
    expect(await screen.findByText('Nenhum download na fila.')).toBeInTheDocument()
    expect(screen.queryByTitle(/Bull Board/)).not.toBeInTheDocument()
  })

  it('is hidden when the integration is off, and its address falls back to Mangas', async () => {
    vi.mocked(fetchServerConfig).mockResolvedValue({ ...CONFIG, animesfhd: false })
    open()
    expect(await screen.findByTitle('Bull Board — Mangas')).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: 'Dublados' })).not.toBeInTheDocument()
    expect(siteApi.fetchDownloadsOverview).not.toHaveBeenCalled()
  })

  it('shows the state and the use of the day of each source', async () => {
    open()
    const [fenix, animesFhd] = within(await screen.findByRole('list', { name: 'Fontes' })).getAllByRole('listitem')
    for (const text of ['FenixFlix', 'Normal', '12 de 50 vídeos hoje']) expect(fenix).toHaveTextContent(text)
    for (const text of ['AnimesFHD', 'reserva', 'Normal', '3 de 50 vídeos hoje']) expect(animesFhd).toHaveTextContent(text)
  })

  it('shows until when the site is paused and why', async () => {
    const until = new Date()
    until.setHours(23, 59, 30)
    answer({ sources: [source({ state: 'paused', until: until.toISOString(), reason: 'o site recusou um vídeo' })] })
    open()
    expect(await screen.findByText('Pausado até 23:59')).toBeInTheDocument()
    expect(screen.getByText('o site recusou um vídeo')).toBeInTheDocument()
  })

  it('shows the day when the pause ends on another one', async () => {
    answer({ sources: [source({ state: 'paused', until: new Date(2099, 0, 2, 14, 55).toISOString(), reason: 'x' })] })
    open()
    expect(await screen.findByText('Pausado até 14:55 de 02/01')).toBeInTheDocument()
  })

  it('shows that the daily limit was reached', async () => {
    answer({ sources: [source({ state: 'dailyLimit', until: new Date(2099, 0, 3).toISOString(), reason: 'teto de 50 vídeos por dia', daily: { used: 50, limit: 50 } })] })
    open()
    expect(await screen.findByText('Teto diário atingido até 00:00 de 03/01')).toBeInTheDocument()
    expect(screen.getByText('50 de 50 vídeos hoje')).toBeInTheDocument()
  })

  it('lists the queue in order, with the stage of each episode', async () => {
    answer({
      items: [
        item(101, { state: 'refused', message: REASON }), item(102, { state: 'failed', message: 'conversão para MKV falhou' }), item(103, { state: 'downloading', progress: 42 }),
        item(104, { state: 'converting' }), item(105, { state: 'importing' }), item(106, { state: 'unavailable', message: 'ninguém tem' }), item(900, { source: 'animesfhd', seriesId: 8, seriesTitle: null, episode: null }),
      ],
    })
    open()
    expect(await (await rowOf('S02E03')).findByText('Baixando 42%')).toBeInTheDocument()
    const rows = screen.getAllByRole('row').slice(1)
    const stages = [REASON, 'conversão para MKV falhou', 'Baixando 42%', 'Convertendo', 'Importando', 'Sem dublado', 'Na fila']
    expect(rows).toHaveLength(stages.length)
    stages.forEach((stage, index) => expect(rows[index]).toHaveTextContent(stage))
    expect(rows[5]).toHaveTextContent('ninguém tem')
    expect(within(rows[0]).getByRole('cell', { name: 'FenixFlix' })).toBeInTheDocument()
    expect(within(rows[6]).getByRole('cell', { name: 'AnimesFHD' })).toBeInTheDocument()
    expect(rows[0]).toHaveTextContent('Recusado')
    expect(rows[1]).toHaveTextContent('Falhou')
    expect(within(rows[0]).getByRole('link', { name: 'Duke' })).toHaveAttribute('href', '/sonarr/7')
    expect(rows[0]).toHaveTextContent('Título 101')
    // Sonarr gave no names.
    expect(within(rows[6]).getByRole('link', { name: 'Série 8' })).toHaveAttribute('href', '/sonarr/8')
    expect(rows[6]).toHaveTextContent('Episódio de id 900')
    expect(screen.queryByRole('button', { name: /Tentar de novo|Baixar/ })).not.toBeInTheDocument()
  })

  it('shows the series that stopped and how many episodes were not asked', async () => {
    answer({ stoppedSeries: [{ seriesId: 7, seriesTitle: 'Duke', reason: REASON, remaining: 33 }, { seriesId: 8, seriesTitle: 'Wire', reason: REASON, remaining: 1 }] })
    open()
    const list = within(await screen.findByRole('list', { name: 'Séries paradas' }))
    const [duke, wire] = list.getAllByRole('listitem')
    expect(duke).toHaveTextContent(`${REASON}. A fila parou: 33 episódios não foram pedidos.`)
    expect(within(duke).getByRole('link', { name: 'Duke' })).toHaveAttribute('href', '/sonarr/7')
    expect(wire).toHaveTextContent('1 episódio não foi pedido')
  })

  it('cancels a series once, from its first episode that can still stop', async () => {
    answer({ items: [item(101, { state: 'refused', message: REASON }), item(102, { state: 'downloading', progress: 1 }), item(201, { seriesId: 8, seriesTitle: 'Wire' }), item(103)] })
    open()
    const button = await (await rowOf('S02E02')).findByRole('button', { name: 'Cancelar série Duke' })
    expect(screen.getAllByRole('button', { name: /^Cancelar série/ })).toHaveLength(2)
    answer({ items: [item(101, { state: 'refused', message: REASON })] })
    fireEvent.click(button)
    await waitFor(() => expect(siteApi.stopDownloads).toHaveBeenCalledExactlyOnceWith(7))
    await waitFor(() => expect(screen.queryByText('S02E02')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: /^Cancelar série/ })).not.toBeInTheDocument()
  })

  it('offers no cancel for what Sonarr is already importing', async () => {
    answer({ items: [item(101, { state: 'importing' })] })
    open()
    expect(await screen.findByText('Importando')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Cancelar série/ })).not.toBeInTheDocument()
  })

  it('says why the queue could not be read, and reads it again on request', async () => {
    vi.mocked(siteApi.fetchDownloadsOverview).mockRejectedValueOnce({ isAxiosError: true, response: { status: 500, data: { error: 'sem disco' } }, message: 'x' })
    open()
    expect(await screen.findByText(/sem disco/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }))
    expect(await screen.findByText('Nenhum download na fila.')).toBeInTheDocument()
  })
})

describe('QueuesPage Dublados refresh', () => {
  const reads = () => vi.mocked(siteApi.fetchDownloadsOverview).mock.calls.length
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  it('reads every 3 s while there is something in the queue, and stops once it is over', async () => {
    vi.useFakeTimers()
    answer({ items: [item(101)] })
    open()
    await pass(100)
    expect(reads()).toBe(1)
    await pass(3000)
    expect(reads()).toBe(2)
    // Ended with a failure: nothing is going on any more.
    answer({ items: [item(101, { state: 'failed', message: 'x' })] })
    await pass(3000)
    expect(reads()).toBe(3)
    await pass(60_000)
    expect(reads()).toBe(3)
  })

  it('reads every 3 s during a pause', async () => {
    vi.useFakeTimers()
    answer({ sources: [source({ state: 'paused', until: '2099-01-02T17:55:00Z', reason: 'x' })] })
    open()
    await pass(100)
    await pass(6000)
    expect(reads()).toBe(3)
  })
})
