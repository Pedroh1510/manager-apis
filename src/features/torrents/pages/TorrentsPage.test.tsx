import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TorrentsPage } from './TorrentsPage'
import * as api from '../services/api'
import type { TorrentsSummary } from '../services/types'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api')

function summary(overrides: Partial<TorrentsSummary> = {}): TorrentsSummary {
  return {
    counts: { downloading: 3, completed: 12, queued: 1, stopped: 2 },
    overallEtaSeconds: 5400,
    etaUnknownCount: 0,
    active: [],
    ...overrides,
  }
}

const NOW = new Date(2026, 11, 16, 12, 0)
const NOW_SECONDS = NOW.getTime() / 1000
const ADDED_LOCAL = new Date(2026, 11, 14, 9, 5).getTime() / 1000

const httpError = (status: number, error: string) => ({ isAxiosError: true, response: { status, data: { error } }, message: 'x' })
const card = (label: string) => screen.getByText(label).closest('[data-testid="torrent-card"]') as HTMLElement

beforeEach(() => vi.resetAllMocks())
afterEach(() => vi.useRealTimers())

describe('TorrentsPage', () => {
  it('shows the count cards and overall eta', async () => {
    vi.mocked(api.fetchTorrents).mockResolvedValue(summary())
    renderWithProviders(<TorrentsPage />)

    await screen.findByText('Baixando')
    expect(within(card('Baixando')).getByText('3')).toBeInTheDocument()
    expect(within(card('Concluídos')).getByText('12')).toBeInTheDocument()
    expect(within(card('Na fila')).getByText('1')).toBeInTheDocument()
    expect(within(card('Parados')).getByText('2')).toBeInTheDocument()
    expect(within(card('ETA geral')).getByText('1h 30min')).toBeInTheDocument()
  })

  it('shows how many torrents have no estimate', async () => {
    vi.mocked(api.fetchTorrents).mockResolvedValue(summary({ etaUnknownCount: 2 }))
    renderWithProviders(<TorrentsPage />)
    expect(await screen.findByText('+2 sem estimativa')).toBeInTheDocument()
  })

  it('hides the no-estimate note when every torrent has an eta', async () => {
    vi.mocked(api.fetchTorrents).mockResolvedValue(summary({ etaUnknownCount: 0 }))
    renderWithProviders(<TorrentsPage />)
    await screen.findByText('Baixando')
    expect(screen.queryByText(/sem estimativa/)).not.toBeInTheDocument()
  })

  it('lists active torrents by shortest eta by default', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    vi.mocked(api.fetchTorrents).mockResolvedValue(summary({
      active: [
        { hash: 'a', name: 'Show A', progress: 0.456, downloadSpeed: 2621440, etaSeconds: 125, category: '', addedOn: NOW_SECONDS - 3 * 60 },
        { hash: 'b', name: 'Show B', progress: 0.1, downloadSpeed: 51200, etaSeconds: null, category: 'anime', addedOn: ADDED_LOCAL },
      ],
    }))
    renderWithProviders(<TorrentsPage />)

    const table = await screen.findByRole('table')
    const headers = within(table).getAllByRole('columnheader').map((th) => th.textContent)
    expect(headers).toEqual(['Nome', 'Progresso', 'Velocidade', 'ETA', 'Categoria', 'Adicionado'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual(['Show A', 'Show B'])
    expect(within(rows[0]).getAllByRole('cell').map((td) => td.textContent)).toEqual(['Show A', '46%', '2.5 MB/s', '2min', '—', 'há 3 min'])
    expect(within(rows[1]).getAllByRole('cell').map((td) => td.textContent)).toEqual(['Show B', '10%', '50 KB/s', '—', 'anime', 'há 2 dias'])
    expect(within(rows[1]).getByText('há 2 dias')).toHaveAttribute('title', '14/12/2026 09:05')
  })

  it('shows the empty state without a table', async () => {
    vi.mocked(api.fetchTorrents).mockResolvedValue(summary({ active: [] }))
    renderWithProviders(<TorrentsPage />)
    expect(await screen.findByText('Nenhum torrent baixando')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows the spinner on first load', () => {
    vi.mocked(api.fetchTorrents).mockReturnValue(new Promise(() => {}))
    renderWithProviders(<TorrentsPage />)
    expect(screen.getByRole('status', { name: 'Carregando' })).toBeInTheDocument()
    expect(screen.queryByText('Baixando')).not.toBeInTheDocument()
  })

  it('shows the server error message on 502', async () => {
    vi.mocked(api.fetchTorrents).mockRejectedValue(httpError(502, 'qBittorrent indisponível em http://qbit:8080: timeout'))
    renderWithProviders(<TorrentsPage />)
    expect(await screen.findByText('qBittorrent indisponível em http://qbit:8080: timeout')).toBeInTheDocument()
  })

  it('shows not configured on 503', async () => {
    vi.mocked(api.fetchTorrents).mockRejectedValue(httpError(503, 'qBittorrent não configurado (QBITTORRENT_URL ausente)'))
    renderWithProviders(<TorrentsPage />)
    expect(await screen.findByText('qBittorrent não configurado')).toBeInTheDocument()
  })

  describe('sorting and filtering', () => {
    const ACTIVE = [
      { hash: 'a', name: 'Pokémon', progress: 0.9, downloadSpeed: 10, etaSeconds: 60, category: '', addedOn: NOW_SECONDS },
      { hash: 'b', name: 'Bleach', progress: 0.2, downloadSpeed: 30, etaSeconds: 120, category: '', addedOn: NOW_SECONDS },
      { hash: 'c', name: 'Naruto', progress: 0.5, downloadSpeed: 20, etaSeconds: null, category: '', addedOn: NOW_SECONDS },
    ]
    const names = () => screen.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell')[0].textContent)
    const header = (name: string) => screen.getByRole('columnheader', { name })
    const clickHeader = (name: string) => userEvent.click(within(header(name)).getByRole('button'))
    const location = () => screen.getByTestId('location').textContent

    async function openPage(route = '/torrents') {
      vi.mocked(api.fetchTorrents).mockResolvedValue(summary({ active: ACTIVE }))
      renderWithProviders(<TorrentsPage />, { route })
      await screen.findByText('Baixando')
    }

    it('marks eta ascending as the default sort', async () => {
      await openPage()
      expect(names()).toEqual(['Pokémon', 'Bleach', 'Naruto'])
      expect(header('ETA')).toHaveAttribute('aria-sort', 'ascending')
      expect(header('Nome')).not.toHaveAttribute('aria-sort')
    })

    it.each([
      ['Nome', 'ascending', '?ordem=nome'],
      ['Progresso', 'descending', '?ordem=progresso&dir=desc'],
      ['Velocidade', 'descending', '?ordem=velocidade&dir=desc'],
      ['Categoria', 'ascending', '?ordem=categoria'],
      ['Adicionado', 'descending', '?ordem=adicionado&dir=desc'],
    ])('first click on %s sorts %s', async (column, ariaSort, query) => {
      await openPage()
      await clickHeader(column)
      expect(header(column)).toHaveAttribute('aria-sort', ariaSort)
      expect(location()).toBe(`/torrents${query}`)
    })

    it('reverses the sorted column on the second click', async () => {
      await openPage()
      await clickHeader('Progresso')
      expect(names()).toEqual(['Pokémon', 'Naruto', 'Bleach'])
      await clickHeader('Progresso')
      expect(names()).toEqual(['Bleach', 'Naruto', 'Pokémon'])
      expect(location()).toBe('/torrents?ordem=progresso')
    })

    it('uses the first direction of the new column, not the current one', async () => {
      await openPage('/torrents?ordem=progresso&dir=desc')
      await clickHeader('Nome')
      expect(names()).toEqual(['Bleach', 'Naruto', 'Pokémon'])
      expect(location()).toBe('/torrents?ordem=nome')
    })

    it('goes back to eta ascending from another column', async () => {
      await openPage('/torrents?ordem=progresso&dir=desc')
      await clickHeader('ETA')
      expect(names()).toEqual(['Pokémon', 'Bleach', 'Naruto'])
      expect(location()).toBe('/torrents')
    })

    it('reverses the default column on its first click and drops the defaults from the url on the next', async () => {
      await openPage()
      await clickHeader('ETA')
      expect(names()).toEqual(['Bleach', 'Pokémon', 'Naruto'])
      expect(location()).toBe('/torrents?dir=desc')
      await clickHeader('ETA')
      expect(location()).toBe('/torrents')
    })

    it('filters by name while typing and keeps the sort', async () => {
      await openPage('/torrents?ordem=velocidade')
      await userEvent.type(screen.getByRole('searchbox', { name: 'Filtrar pelo nome' }), 'POKE')
      expect(names()).toEqual(['Pokémon'])
      expect(location()).toBe('/torrents?ordem=velocidade&nome=POKE')
      await userEvent.clear(screen.getByRole('searchbox'))
      expect(names()).toHaveLength(3)
      expect(location()).toBe('/torrents?ordem=velocidade')
    })

    it('restores sort, direction and filter from the url', async () => {
      await openPage('/torrents?ordem=nome&dir=desc&nome=e')
      expect(screen.getByRole('searchbox')).toHaveValue('e')
      expect(names()).toEqual(['Pokémon', 'Bleach'])
    })

    it('falls back to the default sort on unknown url values', async () => {
      await openPage('/torrents?ordem=toString&dir=x')
      expect(names()).toEqual(['Pokémon', 'Bleach', 'Naruto'])
      expect(header('ETA')).toHaveAttribute('aria-sort', 'ascending')
    })

    it('says when no torrent matches the filter', async () => {
      await openPage('/torrents?nome=xyz')
      expect(screen.getByText('Nenhum torrent baixando com esse nome')).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
    })
  })
})
