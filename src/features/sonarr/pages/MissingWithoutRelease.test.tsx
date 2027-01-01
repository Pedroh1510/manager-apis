import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MissingEpisodesPage } from './MissingEpisodesPage'
import * as api from '../services/api'
import type { MissingEpisode, MissingPage, ReleaseSummary } from '../services/types'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchMissing: vi.fn(),
  fetchReleases: vi.fn(),
  grabRelease: vi.fn(),
}))

const DAY_MS = 24 * 60 * 60 * 1000
const episode = (episodeId: number, isWithoutRelease: boolean): MissingEpisode => ({
  episodeId, seriesId: 1, seriesTitle: 'Baki', seasonNumber: 2, episodeNumber: episodeId, title: `Ep ${episodeId}`, airDateUtc: '2020-06-04T00:00:00Z',
  lastSearchTime: new Date(Date.now() - 3 * DAY_MS).toISOString(), isWithoutRelease,
})
const refused = (guid: string, reason: string): ReleaseSummary => ({
  guid, indexerId: 3, title: guid, indexer: 'Nyaa', quality: 'SDTV', size: 1, seeders: 1, leechers: 0, ageHours: 1, approved: false, rejections: [reason],
})
const pageOf = (records: MissingEpisode[], rest: Partial<MissingPage> = {}): MissingPage => ({ page: 1, pageSize: 20, totalRecords: records.length, records, ...rest })

const renderPage = (route = '/sonarr/faltantes') => renderWithProviders(<MissingEpisodesPage />, { route, path: '/sonarr/faltantes' })
const rowOf = async (code: string) => (await screen.findByRole('checkbox', { name: `Selecionar Baki ${code}` })).closest('tbody') as HTMLElement
const filterChip = () => screen.getByRole('button', { name: 'Sem lançamento' })
const NO_FILTERS = { name: '', onlyWithoutRelease: false, sort: '' }

beforeEach(() => {
  vi.mocked(api.fetchMissing).mockReset().mockResolvedValue(pageOf([episode(1, true), episode(2, false)]))
  vi.mocked(api.fetchReleases).mockReset().mockResolvedValue([])
  vi.mocked(api.grabRelease).mockReset()
})

describe('MissingEpisodesPage: Sem lançamento', () => {
  it('marks only the episodes without a release, with the days since the search', async () => {
    renderPage()
    const marked = await rowOf('S02E01')
    expect(marked).toHaveTextContent('Sem lançamento')
    expect(marked).toHaveTextContent('buscado há 3 dias')
    const other = await rowOf('S02E02')
    expect(other).not.toHaveTextContent('Sem lançamento')
    expect(within(other).queryByRole('button', { name: /Ver por quê/ })).not.toBeInTheDocument()
  })

  it('the filter goes to the url and the server, from page 1, and back', async () => {
    renderPage('/sonarr/faltantes?page=2')
    await rowOf('S02E01')
    expect(filterChip()).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(filterChip())
    expect(screen.getByTestId('location')).toHaveTextContent('/sonarr/faltantes?semLancamento=1')
    await waitFor(() => expect(api.fetchMissing).toHaveBeenLastCalledWith(1, { ...NO_FILTERS, onlyWithoutRelease: true }))
    expect(filterChip()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(filterChip())
    expect(screen.getByTestId('location').textContent).toBe('/sonarr/faltantes')
  })

  it('sorts by the last search through the url, and ignores an unknown order', async () => {
    const first = renderPage('/sonarr/faltantes?ordem=xyz')
    await rowOf('S02E01')
    expect(api.fetchMissing).toHaveBeenCalledWith(1, NO_FILTERS)
    fireEvent.change(screen.getByRole('combobox', { name: 'Ordenar por' }), { target: { value: 'busca-antiga' } })
    expect(screen.getByTestId('location')).toHaveTextContent('/sonarr/faltantes?ordem=busca-antiga')
    await waitFor(() => expect(api.fetchMissing).toHaveBeenLastCalledWith(1, { ...NO_FILTERS, sort: 'busca-antiga' }))
    first.unmount()
  })

  it('says when no episode is without a release', async () => {
    vi.mocked(api.fetchMissing).mockResolvedValue(pageOf([], { filteredEpisodeIds: [] }))
    const alone = renderPage('/sonarr/faltantes?semLancamento=1')
    expect(await screen.findByText('Nenhum episódio sem lançamento')).toBeInTheDocument()
    alone.unmount()
    renderPage('/sonarr/faltantes?semLancamento=1&nome=baki')
    expect(await screen.findByText('Nenhum episódio sem lançamento em série com esse nome')).toBeInTheDocument()
  })

  it('"Ver por quê" searches only that episode and sums up the refusals in the row, grabbing nothing', async () => {
    let answer: (releases: ReleaseSummary[]) => void = () => {}
    vi.mocked(api.fetchReleases).mockReturnValue(new Promise((resolve) => { answer = resolve }))
    renderPage()
    const row = await rowOf('S02E01')
    expect(api.fetchReleases).not.toHaveBeenCalled()
    fireEvent.click(within(row).getByRole('button', { name: 'Ver por quê Baki S02E01' }))
    expect(await within(row).findByText('Consultando indexers…')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: 'Ver por quê Baki S02E01' })).toBeDisabled()
    expect(vi.mocked(api.fetchReleases).mock.calls).toEqual([[{ episodeId: 1 }]])

    answer([refused('a', 'Custom Formats  have score 0 below Series profile minimum 1'), refused('b', 'SDTV is not wanted in profile')])
    expect(await within(row).findByText('2 recusados: Modo de idioma (1), qualidade (1)')).toBeInTheDocument()
    expect(api.grabRelease).not.toHaveBeenCalled()
  })

  it('"Ver por quê" tells an empty search from a failed one', async () => {
    renderPage()
    const row = await rowOf('S02E01')
    const button = within(row).getByRole('button', { name: 'Ver por quê Baki S02E01' })
    fireEvent.click(button)
    expect(await within(row).findByText('nenhum resultado')).toBeInTheDocument()

    vi.mocked(api.fetchReleases).mockRejectedValue({ isAxiosError: true, response: { status: 502, data: { error: 'Sonarr indisponível' } } })
    fireEvent.click(button)
    expect(await within(row).findByText('Sonarr indisponível')).toBeInTheDocument()
    expect(within(row).queryByText('nenhum resultado')).not.toBeInTheDocument()
  })
})
