import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import * as api from '../services/api'
import { translationQueue, translatorStatus } from '../test/fixtures'
import { TranslationsPage } from './TranslationsPage'

vi.mock('../services/api')

const STUCK = 'Fila parada: PC desligado ou Ollama fora'
const RUNNING = { id: 7, title: 'Primal - S01E07 - Plague', seriesId: 1, startedAt: '2026-12-31T11:57:55Z', translatedLines: 128 }
const QUEUED = { id: 8, title: 'Primal - S01E08 - Coven', seriesId: 1, createdAt: '2026-12-31T11:58:00Z' }
const FAILED = { id: 5, title: 'Andor - S01E01 - Kassa', seriesId: null, failedAt: '2026-12-30T11:58:00Z', reason: 'connection refused' }
const COMPLETED = { id: 4, title: 'Primal - S01E06 - Scent', seriesId: 1, completedAt: '2026-12-29T13:02:00Z' }

const KEPT = {
  id: 900, seriesId: 217, title: 'Chuhai Lips - S01E03', release: '[ToonsHub] Chuhai Lips - 03 (OV)', action: 'kept' as const,
  reason: 'Nenhum outro lançamento aprovado', checkedAt: '2026-12-31T12:00:00Z',
}
const REPLACED = { ...KEPT, id: 901, title: 'Chuhai Lips - S01E06', action: 'replaced' as const }
const HALF_DONE = { ...KEPT, id: 902, title: 'Chuhai Lips - S01E07', action: 'half_done' as const }

const httpError = (status: number, error: string) => ({ isAxiosError: true, response: { status, data: { error } }, message: 'x' })
const counter = (label: string) => within(screen.getByRole('region', { name: 'Resumo' })).getByText(label).nextElementSibling?.textContent
const openTab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }))

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.fetchTranslationQueue).mockResolvedValue(translationQueue({
    queued: [QUEUED], translating: [RUNNING], failed: [FAILED], completed: [COMPLETED], completedTotal: 30, completedLastWeek: 12,
  }))
  vi.mocked(api.fetchTranslatorStatus).mockResolvedValue(translatorStatus())
  vi.mocked(api.fetchNothingToTranslate).mockResolvedValue([KEPT, REPLACED, HALF_DONE])
})

afterEach(() => vi.useRealTimers())

describe('TranslationsPage', () => {
  it('shows the four counters', async () => {
    renderWithProviders(<TranslationsPage />)
    await screen.findByText(RUNNING.title)
    expect(['Na fila', 'Traduzindo', 'Concluídas (7 dias)', 'Falhas'].map(counter)).toEqual(['1', '1', '12', '1'])
  })

  it('the running card shows the lines so far, the time and a bar without a percentage', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T12:00:00Z'), shouldAdvanceTime: true })
    renderWithProviders(<TranslationsPage />)
    const card = await screen.findByRole('region', { name: 'Traduzindo agora' })
    expect(within(card).getByRole('link', { name: RUNNING.title })).toHaveAttribute('href', '/sonarr/1')
    expect(within(card).getByText('128 linhas traduzidas')).toBeInTheDocument()
    expect(within(card).getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
    expect(within(card).getByText(/^2 min 0\d s$/)).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(60_000))
    expect(within(card).getByText(/^3 min 0\d s$/)).toBeInTheDocument()
  })

  it('says when nothing is running and hides an unknown line count', async () => {
    vi.mocked(api.fetchTranslationQueue).mockResolvedValue(translationQueue())
    const idle = renderWithProviders(<TranslationsPage />)
    expect(await screen.findByText('Nenhuma tradução em andamento')).toBeInTheDocument()
    idle.unmount()

    vi.mocked(api.fetchTranslationQueue).mockResolvedValue(translationQueue({ translating: [{ ...RUNNING, translatedLines: null }] }))
    renderWithProviders(<TranslationsPage />)
    await screen.findByText(RUNNING.title)
    expect(screen.queryByText(/linhas? traduzidas?/)).not.toBeInTheDocument()
  })

  it('the translator card covers every state', async () => {
    const cases: [Parameters<typeof translatorStatus>[0], string[]][] = [
      [{}, ['No ar', 'Modelo legendas-ptbr presente']],
      [{ hasModel: false }, ['No ar', 'Modelo legendas-ptbr ausente']],
      [{ state: 'offline', hasModel: false, reason: 'timeout' }, ['Fora do ar', 'timeout', STUCK]],
      [{ state: 'not_configured', hasModel: false }, ['Não configurado']],
    ]
    for (const [status, texts] of cases) {
      vi.mocked(api.fetchTranslatorStatus).mockResolvedValue(translatorStatus(status))
      const { unmount } = renderWithProviders(<TranslationsPage />)
      const card = await screen.findByRole('region', { name: 'Tradutor (Ollama no PC)' })
      for (const text of texts) expect(await within(card).findByText(text)).toBeInTheDocument()
      if (!texts.includes(STUCK)) expect(screen.queryByText(STUCK)).not.toBeInTheDocument()
      unmount()
    }
  })

  it('an offline translator with an empty queue holds nothing up', async () => {
    vi.mocked(api.fetchTranslationQueue).mockResolvedValue(translationQueue({ failed: [FAILED] }))
    vi.mocked(api.fetchTranslatorStatus).mockResolvedValue(translatorStatus({ state: 'offline', hasModel: false }))
    renderWithProviders(<TranslationsPage />)
    await screen.findByText('Fora do ar')
    await screen.findByText('Nenhuma tradução em andamento')
    expect(screen.queryByText(STUCK)).not.toBeInTheDocument()
  })

  it('switches tabs, keeping the choice in the url', async () => {
    renderWithProviders(<TranslationsPage />)
    expect(await screen.findByRole('link', { name: QUEUED.title })).toHaveAttribute('href', '/sonarr/1')

    openTab(/Concluídas/)
    expect(screen.getByRole('link', { name: COMPLETED.title })).toBeInTheDocument()
    expect(screen.getByText('mostrando 1 de 30')).toBeInTheDocument()
    expect(screen.queryByText(QUEUED.title)).not.toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('?aba=concluidas')

    openTab(/Falhas/)
    expect(screen.getByText(FAILED.title)).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: FAILED.title })).not.toBeInTheDocument()
    expect(screen.getByText('connection refused')).toBeInTheDocument()
  })

  it('opens the tab named in the url and explains an empty one', async () => {
    vi.mocked(api.fetchTranslationQueue).mockResolvedValue(translationQueue())
    renderWithProviders(<TranslationsPage />, { route: '/sonarr/traducoes?aba=falhas' })
    expect(await screen.findByText('Nenhuma falha')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Falhas/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('lists the files without anything to translate and what was done', async () => {
    renderWithProviders(<TranslationsPage />)
    await screen.findByText(RUNNING.title)
    expect(api.fetchNothingToTranslate).not.toHaveBeenCalled()
    openTab(/Sem legenda para traduzir/)
    expect(screen.getByTestId('location')).toHaveTextContent('?aba=sem-legenda')

    const row = (title: string) => within(screen.getByRole('link', { name: title }).closest('li')!)
    await screen.findByRole('link', { name: KEPT.title })
    expect(screen.getByRole('link', { name: KEPT.title })).toHaveAttribute('href', '/sonarr/217')
    for (const text of [KEPT.release, KEPT.reason, 'Mantido']) expect(row(KEPT.title).getByText(text)).toBeInTheDocument()
    expect(row(REPLACED.title).getByText('Trocado')).toBeInTheDocument()
    expect(row(HALF_DONE.title).getByText('Incompleto')).toBeInTheDocument()
  })

  it('explains an empty or failed list of files without subtitle', async () => {
    vi.mocked(api.fetchNothingToTranslate).mockResolvedValue([])
    const empty = renderWithProviders(<TranslationsPage />, { route: '/sonarr/traducoes?aba=sem-legenda' })
    expect(await screen.findByText('Nenhum episódio sem legenda para traduzir')).toBeInTheDocument()
    empty.unmount()

    vi.mocked(api.fetchNothingToTranslate).mockRejectedValue(httpError(500, 'registro ilegível'))
    renderWithProviders(<TranslationsPage />, { route: '/sonarr/traducoes?aba=sem-legenda' })
    expect(await screen.findByText(/registro ilegível/)).toBeInTheDocument()
  })

  it('retries a failure and reads the queue again', async () => {
    renderWithProviders(<TranslationsPage />, { route: '/sonarr/traducoes?aba=falhas' })
    fireEvent.click(await screen.findByRole('button', { name: `Tentar de novo: ${FAILED.title}` }))
    expect(await screen.findByText('Tradução enviada de novo')).toBeInTheDocument()
    expect(vi.mocked(api.retryTranslation).mock.calls[0][0]).toBe(5)
    await waitFor(() => expect(api.fetchTranslationQueue).toHaveBeenCalledTimes(2))
  })

  it('cancels a queued or running translation only after confirming', async () => {
    renderWithProviders(<TranslationsPage />)
    for (const { id, title } of [QUEUED, RUNNING]) {
      vi.mocked(api.cancelTranslation).mockClear()
      fireEvent.click(await screen.findByRole('button', { name: `Cancelar: ${title}` }))
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByText(title)).toBeInTheDocument()
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(api.cancelTranslation).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: `Cancelar: ${title}` }))
      fireEvent.click(screen.getByRole('button', { name: 'Cancelar tradução' }))
      await waitFor(() => expect(vi.mocked(api.cancelTranslation).mock.calls[0]?.[0]).toBe(id))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }
  })

  it('a refused action shows why and refreshes the queue', async () => {
    vi.mocked(api.retryTranslation).mockRejectedValue(httpError(409, 'o estado da tradução mudou'))
    renderWithProviders(<TranslationsPage />, { route: '/sonarr/traducoes?aba=falhas' })
    fireEvent.click(await screen.findByRole('button', { name: /^Tentar de novo/ }))
    expect(await screen.findByText('o estado da tradução mudou')).toBeInTheDocument()
    await waitFor(() => expect(api.fetchTranslationQueue).toHaveBeenCalledTimes(2))
  })

  it('says lingarr is not configured on a 503 and shows other failures', async () => {
    vi.mocked(api.fetchTranslationQueue).mockRejectedValue(httpError(503, 'Lingarr não configurado (LINGARR_URL ausente)'))
    vi.mocked(api.fetchTranslatorStatus).mockRejectedValue(httpError(503, 'x'))
    const off = renderWithProviders(<TranslationsPage />)
    expect(await screen.findByText('Lingarr não configurado')).toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    off.unmount()

    vi.mocked(api.fetchTranslationQueue).mockRejectedValue(httpError(502, 'Lingarr fora: timeout'))
    renderWithProviders(<TranslationsPage />)
    expect(await screen.findByText(/Lingarr fora: timeout/)).toBeInTheDocument()
  })

  it('keeps the last queue on screen when an update fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    renderWithProviders(<TranslationsPage />)
    await screen.findByText(RUNNING.title)
    vi.mocked(api.fetchTranslationQueue).mockRejectedValue(httpError(502, 'Lingarr fora: timeout'))
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(await screen.findByText(/Lingarr fora: timeout/)).toBeInTheDocument()
    expect(screen.getByText(RUNNING.title)).toBeInTheDocument()
  })

  it('polls every 10s with work in the queue and every 60s without', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const busy = renderWithProviders(<TranslationsPage />)
    await act(() => vi.advanceTimersByTimeAsync(100))
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(api.fetchTranslationQueue).toHaveBeenCalledTimes(2)
    busy.unmount()

    vi.mocked(api.fetchTranslationQueue).mockClear().mockResolvedValue(translationQueue({ failed: [FAILED] }))
    renderWithProviders(<TranslationsPage />)
    await act(() => vi.advanceTimersByTimeAsync(100))
    await act(() => vi.advanceTimersByTimeAsync(50_000))
    expect(api.fetchTranslationQueue).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(api.fetchTranslationQueue).toHaveBeenCalledTimes(2)
  })
})
