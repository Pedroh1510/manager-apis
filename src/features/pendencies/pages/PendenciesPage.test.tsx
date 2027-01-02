import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestQueryClient, renderWithProviders } from '../../../test/renderWithProviders'
import { PENDENCIES_QUERY_KEY } from '../hooks/usePendencies'
import * as sonarrApi from '../../sonarr/services/api'
import * as api from '../services/api'
import type { PendencyReport } from '../services/types'
import { KEPT, PENDENCY_REPORT, STALLED } from '../test/fixtures'
import { PendenciesPage } from './PendenciesPage'

vi.mock('../services/api')
vi.mock('../../sonarr/services/api')

const group = (name: string) => screen.findByRole('region', { name })
const EMPTY: PendencyReport = { groups: PENDENCY_REPORT.groups.map(({ type }) => ({ type, state: 'ok', reason: null, items: [], ignored: [] })), count: 0 }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.fetchPendencies).mockResolvedValue(PENDENCY_REPORT)
  vi.mocked(api.setPendencyIgnored).mockResolvedValue()
})

describe('PendenciesPage', () => {
  it('groups by type with the count, and each row leads to its screen', async () => {
    renderWithProviders(<PendenciesPage />)
    const torrents = await group('Torrent parado')
    expect(within(torrents).getByText('2')).toBeInTheDocument()
    expect(within(torrents).getByRole('link', { name: STALLED[0].title })).toHaveAttribute('href', '/torrents')
    expect(within(torrents).getByText('8% baixado')).toBeInTheDocument()
    expect(within(await group('Sem legenda para traduzir')).getByRole('link', { name: KEPT.title })).toHaveAttribute('href', '/sonarr/217')
    expect(within(await group('Falha de tradução')).getByText('Nada pendente')).toBeInTheDocument()
    expect(screen.getByText('3 para resolver')).toBeInTheDocument()
  })

  it('a file without English offers the search for another Legenda EN release, and reads the list again after it', async () => {
    const release = { guid: 'en', indexerId: 3, title: 'Chuhai Lips - 03 [Legenda EN]', indexer: 'Nyaa', quality: 'WEBDL-1080p', size: 1, seeders: 1, leechers: 0, ageHours: 1, approved: true, rejections: [] }
    vi.mocked(sonarrApi.fetchReleases).mockResolvedValue([release])
    vi.mocked(sonarrApi.grabRelease).mockResolvedValue()
    renderWithProviders(<PendenciesPage />)
    await group('Torrent parado')
    expect(screen.getAllByRole('button', { name: /^Escolher outro lançamento/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: `Escolher outro lançamento: ${KEPT.title}` }))
    const drawer = screen.getByRole('dialog', { name: `Releases com Legenda EN — ${KEPT.title}` })
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Baixar' }))
    await waitFor(() => expect(sonarrApi.grabRelease).toHaveBeenCalledWith({ guid: 'en', indexerId: 3, translate: { seriesId: 217, episodeId: 5 } }))
    fireEvent.click(within(drawer).getByRole('button', { name: 'Fechar painel' }))
    await waitFor(() => expect(api.fetchPendencies).toHaveBeenCalledTimes(2))
  })

  it('a service that is down shows as unavailable with the reason and no count', async () => {
    renderWithProviders(<PendenciesPage />)
    const tdarr = await group('Erro de transcode')
    expect(within(tdarr).getByText('Indisponível')).toBeInTheDocument()
    expect(within(tdarr).getByText(/Tdarr indisponível em/)).toBeInTheDocument()
    expect(within(tdarr).queryByText('0')).not.toBeInTheDocument()
    expect(within(tdarr).queryByText('Nada pendente')).not.toBeInTheDocument()
  })

  it('ignoring moves the row to the collapsed section and lowers the count, undo brings it back', async () => {
    renderWithProviders(<PendenciesPage />)
    fireEvent.click(await screen.findByRole('button', { name: `Ignorar: ${STALLED[0].title}` }))
    expect(await screen.findByText('2 para resolver')).toBeInTheDocument()
    expect(api.setPendencyIgnored).toHaveBeenCalledWith(STALLED[0].key, true)
    const ignored = screen.getByText('Ignorados (2)').closest('details') as HTMLDetailsElement
    expect(ignored.open).toBe(false)
    expect(within(ignored).getByText(STALLED[0].title)).toBeInTheDocument()
    expect(within(await group('Torrent parado')).queryByText(STALLED[0].title)).not.toBeInTheDocument()

    fireEvent.click(within(ignored).getByRole('button', { name: `Desfazer: ${STALLED[0].title}`, hidden: true }))
    expect(await screen.findByText('3 para resolver')).toBeInTheDocument()
    expect(api.setPendencyIgnored).toHaveBeenLastCalledWith(STALLED[0].key, false)
    expect(within(await group('Torrent parado')).getByText(STALLED[0].title)).toBeInTheDocument()
  })

  it('a failed ignore keeps the row and says why', async () => {
    vi.mocked(api.setPendencyIgnored).mockRejectedValue(new Error('disco cheio'))
    renderWithProviders(<PendenciesPage />)
    fireEvent.click(await screen.findByRole('button', { name: `Ignorar: ${KEPT.title}` }))
    expect(await screen.findByText('disco cheio')).toBeInTheDocument()
    expect(screen.getByText('3 para resolver')).toBeInTheDocument()
  })

  it('without ignored items there is no ignored section', async () => {
    vi.mocked(api.fetchPendencies).mockResolvedValue(EMPTY)
    renderWithProviders(<PendenciesPage />)
    expect(await screen.findByText('Nenhuma pendência')).toBeInTheDocument()
    expect(screen.queryByText(/Ignorados/)).not.toBeInTheDocument()
  })

  it('an unavailable service is not "no pendencies"', async () => {
    vi.mocked(api.fetchPendencies).mockResolvedValue({ groups: PENDENCY_REPORT.groups.filter(({ state }) => state === 'unavailable'), count: 0 })
    renderWithProviders(<PendenciesPage />)
    expect(await screen.findByText('0 para resolver, 1 serviço indisponível')).toBeInTheDocument()
  })

  it('asks again when it opens, even with a recent answer from the menu', async () => {
    const queryClient = createTestQueryClient()
    queryClient.setDefaultOptions({ queries: { staleTime: 60_000, retry: false } })
    queryClient.setQueryData(PENDENCIES_QUERY_KEY, EMPTY)
    renderWithProviders(<PendenciesPage />, { queryClient })
    await waitFor(() => expect(api.fetchPendencies).toHaveBeenCalledTimes(1))
    expect(await screen.findByText('3 para resolver')).toBeInTheDocument()
  })

  it('shows the error when the server does not answer', async () => {
    vi.mocked(api.fetchPendencies).mockRejectedValue(new Error('offline'))
    renderWithProviders(<PendenciesPage />)
    expect(await screen.findByText('offline')).toBeInTheDocument()
    expect(within(screen.getByText('offline').closest('div')!).getByText('Erro:')).toBeInTheDocument()
  })
})
