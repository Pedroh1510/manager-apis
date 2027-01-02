import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import { fetchServerConfig } from '../../server-config/services/api'
import * as api from '../services/api'
import type { EpisodeDetail, EpisodeState, EpisodeSubtitles, PortugueseSubtitleState, ReleaseSummary, SeriesDetail } from '../services/types'
import { MissingEpisodesPage } from './MissingEpisodesPage'
import { SeriesDetailPage } from './SeriesDetailPage'

vi.mock('../services/api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  fetchSeriesDetail: vi.fn(),
  fetchSeriesQueue: vi.fn(),
  fetchLanguageMode: vi.fn().mockResolvedValue({ mode: 'subtitled', warning: null, canRetry: false }),
  fetchSeriesSubtitles: vi.fn(),
  fetchMissing: vi.fn(),
  fetchReleases: vi.fn(),
  grabRelease: vi.fn(),
}))
vi.mock('../../server-config/services/api')

const CONFIG = { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: true }
const episode = (episodeNumber: number, state: EpisodeState): EpisodeDetail => ({
  id: 30 + episodeNumber, episodeNumber, title: `E${episodeNumber}`, airDateUtc: null, state, monitored: true, file: state === 'downloaded' ? { id: episodeNumber, size: 1 } : null,
})
const ryddel: SeriesDetail = {
  id: 7, tvdbId: null, imdbId: null, title: 'Ryddel', alternateTitles: [], year: 2026, status: 'ended', network: '', overview: '', sizeOnDisk: 0, episodeFileCount: 0, episodeCount: 0,
  seasons: [{ seasonNumber: 1, monitored: true, episodeFileCount: 0, episodeCount: 0, episodes: [episode(1, 'missing'), episode(2, 'unaired'), episode(3, 'tba'), episode(4, 'downloaded')] }],
}
const SCORE = 'Custom Formats Legenda EN have score -10000 below Series profile minimum 0'
const english: ReleaseSummary = {
  guid: 'en', indexerId: 3, title: '[ToonsHub] Ryddel S01E01 [Legenda EN]', indexer: 'Nyaa', quality: 'WEBDL-1080p', size: 1, seeders: 9, leechers: 0, ageHours: 1, approved: false, rejections: [SCORE],
}
const portuguese: ReleaseSummary = { ...english, guid: 'pt', title: 'Ryddel [Legenda PT-BR]', approved: true, rejections: [] }

const withSubtitles = (pt: PortugueseSubtitleState, warnings: string[] = []) => {
  const subtitles: EpisodeSubtitles = { episodeId: 34, pt, en: 'none', others: [], canTranslate: false }
  vi.mocked(api.fetchSeriesSubtitles).mockResolvedValue({ episodes: [subtitles], summary: { withPortuguese: 0, total: 1, nothingToTranslate: null }, warnings })
}
const renderSeries = async () => {
  renderWithProviders(<SeriesDetailPage />, { route: '/sonarr/7', path: '/sonarr/:seriesId' })
  await screen.findByText('S01E01')
}
const buttonName = (subject: string) => `Baixar com Legenda EN + tradução ${subject}`
const offered = () => screen.queryAllByRole('button', { name: /^Baixar com Legenda EN \+ tradução/ }).map((button) => button.getAttribute('aria-label'))

beforeEach(() => {
  vi.mocked(fetchServerConfig).mockResolvedValue(CONFIG)
  vi.mocked(api.fetchSeriesDetail).mockResolvedValue(ryddel)
  vi.mocked(api.fetchSeriesQueue).mockResolvedValue([])
  vi.mocked(api.fetchReleases).mockReset().mockResolvedValue([portuguese, english])
  vi.mocked(api.grabRelease).mockReset().mockResolvedValue()
  withSubtitles('none')
})

describe('"Baixar com Legenda EN + tradução" on the series page', () => {
  it('shows for a missing episode and for a file without a pt subtitle', async () => {
    await renderSeries()
    await waitFor(() => expect(offered()).toEqual([buttonName('S01E01'), buttonName('S01E04')]))
  })

  it.each(['embedded', 'external', 'translating', 'queued', 'failed'] as const)('does not show for a file whose pt is %s', async (pt) => {
    withSubtitles(pt)
    await renderSeries()
    await screen.findByRole('group', { name: 'Legendas de S01E04' })
    expect(offered()).toEqual([buttonName('S01E01')])
  })

  it('does not show for a file when the subtitles could not all be read', async () => {
    withSubtitles('none', ['Lingarr indisponível'])
    await renderSeries()
    await screen.findByRole('group', { name: 'Legendas de S01E04' })
    expect(offered()).toEqual([buttonName('S01E01')])
  })

  it('does not show without lingarr', async () => {
    vi.mocked(fetchServerConfig).mockResolvedValue({ ...CONFIG, lingarr: false })
    await renderSeries()
    await screen.findByRole('group', { name: 'Legendas de S01E04' })
    expect(offered()).toEqual([])
  })

  it('is blocked while the episode is downloading', async () => {
    vi.mocked(api.fetchSeriesQueue).mockResolvedValue([{ episodeId: 31, state: 'downloading', progress: 5 }])
    await renderSeries()
    await waitFor(() => expect(screen.getByRole('button', { name: buttonName('S01E01') })).toBeDisabled())
  })

  it('lists only the Legenda EN releases and sends the refused one with the episode to translate', async () => {
    await renderSeries()
    fireEvent.click(await screen.findByRole('button', { name: buttonName('S01E01') }))
    const drawer = screen.getByRole('dialog', { name: 'Releases com Legenda EN — S01E01' })
    await within(drawer).findByTestId('release-en')
    expect(within(drawer).queryByTestId('release-pt')).not.toBeInTheDocument()
    expect(api.fetchReleases).toHaveBeenCalledWith({ episodeId: 31 })
    fireEvent.click(within(drawer).getByRole('button', { name: 'Baixar' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Baixar mesmo assim?' })).getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(api.grabRelease).toHaveBeenCalledWith({ guid: 'en', indexerId: 3, translate: { seriesId: 7, episodeId: 31 } }))
    expect(await screen.findByText('Enviado para download. A tradução é pedida depois da importação')).toBeInTheDocument()
  })

  it('says so when no release has an English subtitle', async () => {
    vi.mocked(api.fetchReleases).mockResolvedValue([portuguese])
    await renderSeries()
    fireEvent.click(await screen.findByRole('button', { name: buttonName('S01E01') }))
    expect(await screen.findByText('Nenhum release com Legenda EN para este episódio')).toBeInTheDocument()
  })
})

describe('"Baixar com Legenda EN + tradução" on the missing page', () => {
  it('opens the filtered search of the episode', async () => {
    vi.mocked(api.fetchMissing).mockResolvedValue({
      page: 1, pageSize: 20, totalRecords: 1,
      records: [{ episodeId: 31, seriesId: 7, seriesTitle: 'Ryddel', seasonNumber: 1, episodeNumber: 1, title: 'E1', airDateUtc: null, lastSearchTime: null, isWithoutRelease: false }],
    })
    renderWithProviders(<MissingEpisodesPage />, { route: '/sonarr/faltantes', path: '/sonarr/faltantes' })
    fireEvent.click(await screen.findByRole('button', { name: buttonName('Ryddel S01E01') }))
    const row = await screen.findByTestId('release-en')
    fireEvent.click(within(row).getByRole('button', { name: 'Baixar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }))
    await waitFor(() => expect(api.grabRelease).toHaveBeenCalledWith({ guid: 'en', indexerId: 3, translate: { seriesId: 7, episodeId: 31 } }))
  })
})
