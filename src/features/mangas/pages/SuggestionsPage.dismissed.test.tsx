import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SuggestionsPage } from './SuggestionsPage'
import * as api from '../services/api'
import { createTestQueryClient, renderWithProviders } from '../../../test/renderWithProviders'
import type { CoverSuggestion, CoverSuggestionConflict, CoverSuggestionsResponse } from '../services/types'

vi.mock('../services/api')

const API = import.meta.env.VITE_MANGAS_API_URL
const DISMISSED_URL = '/mangas/sugestoes?aba=recusadas'

function dismissed(idSuggestion: number, decidedAt: string): CoverSuggestion {
  return {
    idSuggestion,
    idManga: 7,
    title: 'Solo Leveling',
    idPlugin: 'nexustoons',
    idMangaPlugin: `item-${idSuggestion}`,
    titlePlugin: `Recusado ${idSuggestion}`,
    score: 0.913,
    band: 'strong',
    titleSimilarity: 0,
    decidedAt,
  }
}

const older = dismissed(1, '2026-12-01T15:00:00.000Z')
const newest = dismissed(2, '2027-01-01T15:00:00.000Z')
const conflict: CoverSuggestionConflict = {
  ...dismissed(3, '2026-12-20T15:00:00.000Z'),
  conflictIdManga: 12,
  conflictTitle: 'Nivelamento Solo',
}
const NOTHING: CoverSuggestionsResponse = { suggestions: [], conflicts: [] }

function renderPage(route = DISMISSED_URL) {
  const queryClient = createTestQueryClient()
  // As in App: changing tabs alone does not refetch a fresh list.
  queryClient.setDefaultOptions({ queries: { retry: false, staleTime: 30_000 } })
  return renderWithProviders(<SuggestionsPage />, { route, queryClient })
}
const cards = () => screen.queryAllByTestId('dismissed-suggestion')
const cardTitled = (title: string) => {
  const card = cards().find((element) => within(element).queryByText(title))
  if (!card) throw new Error(`no dismissed card titled ${title}`)
  return within(card)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.fetchPlugins).mockResolvedValue([{ id: 'nexustoons', name: 'Nexus Toons' }] as never)
  vi.mocked(api.fetchCoverSuggestions).mockResolvedValue(NOTHING)
  vi.mocked(api.fetchDismissedCoverSuggestions).mockResolvedValue({ suggestions: [older, newest], conflicts: [conflict] })
  vi.mocked(api.restoreCoverSuggestion).mockResolvedValue()
  vi.mocked(api.dismissCoverSuggestion).mockResolvedValue()
})

describe('SuggestionsPage dismissed tab', () => {
  it('opens from the tab and keeps it in the URL', async () => {
    renderPage('/mangas/sugestoes')
    expect(screen.getByRole('tab', { name: 'Pendentes' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('Nenhuma sugestão pendente')).toBeInTheDocument()
    expect(api.fetchDismissedCoverSuggestions).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('tab', { name: 'Recusadas' }))

    expect(await screen.findByText('Recusado 1')).toBeInTheDocument()
    expect(screen.getByRole('tabpanel', { name: 'Recusadas' })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent(DISMISSED_URL)
  })

  it('lists everything dismissed, the latest first', async () => {
    renderPage()
    await screen.findByText('Recusado 1')

    expect(cards().map((card) => within(card).getByText(/^Recusado \d$/).textContent)).toEqual(['Recusado 2', 'Recusado 3', 'Recusado 1'])
  })

  it('shows the manga, connector, both covers and when it was dismissed', async () => {
    renderPage()
    await screen.findByText('Recusado 2')
    const card = cardTitled('Recusado 2')

    expect(card.getByRole('link', { name: 'Solo Leveling' })).toHaveAttribute('href', '/mangas/7')
    expect(await card.findByText('Nexus Toons')).toBeInTheDocument()
    expect(card.getByText('Recusada em 01/01/2027')).toBeInTheDocument()
    expect(card.getAllByRole('img').map((img) => img.getAttribute('src'))).toEqual([
      `${API}/mangas/adm/7/cover`,
      `${API}/mangas/nexustoons/cover/item-2`,
    ])
    expect(cardTitled('Recusado 3').getByRole('link', { name: 'Nivelamento Solo' })).toHaveAttribute('href', '/mangas/12')
  })

  it('undo takes it off the list and brings it back to the pending ones', async () => {
    vi.mocked(api.restoreCoverSuggestion).mockImplementation(async () => {
      vi.mocked(api.fetchDismissedCoverSuggestions).mockResolvedValue({ suggestions: [older], conflicts: [conflict] })
      vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({ suggestions: [{ ...newest, decidedAt: null }], conflicts: [] })
    })
    renderPage('/mangas/sugestoes')
    await screen.findByText('Nenhuma sugestão pendente')
    await userEvent.click(screen.getByRole('tab', { name: 'Recusadas' }))
    await screen.findByText('Recusado 2')

    await userEvent.click(cardTitled('Recusado 2').getByRole('button', { name: 'Desfazer' }))

    await waitFor(() => expect(screen.queryByText('Recusado 2')).not.toBeInTheDocument())
    expect(api.restoreCoverSuggestion).toHaveBeenCalledWith(2)
    expect(screen.getByText('Recusado 1')).toBeInTheDocument()
    expect(await screen.findByText('Sugestão de volta às pendentes')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'Pendentes' }))
    expect(await screen.findByText('Recusado 2')).toBeInTheDocument()
  })

  it('shows the api error and refreshes the list when the undo fails', async () => {
    vi.mocked(api.restoreCoverSuggestion).mockRejectedValue({
      response: { status: 409, data: { message: 'Suggestion 2 is no longer dismissed' } },
    })
    renderPage()
    await screen.findByText('Recusado 2')
    vi.mocked(api.fetchDismissedCoverSuggestions).mockResolvedValue({ suggestions: [older], conflicts: [] })

    await userEvent.click(cardTitled('Recusado 2').getByRole('button', { name: 'Desfazer' }))

    expect(await screen.findByText('Suggestion 2 is no longer dismissed')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Recusado 2')).not.toBeInTheDocument())
    expect(screen.getByText('Recusado 1')).toBeInTheDocument()
  })

  it('keeps the suggestion when the undo fails and it is still dismissed', async () => {
    vi.mocked(api.restoreCoverSuggestion).mockRejectedValue(new Error('Network Error'))
    renderPage()
    await screen.findByText('Recusado 2')

    await userEvent.click(cardTitled('Recusado 2').getByRole('button', { name: 'Desfazer' }))

    expect(await screen.findByText('Network Error')).toBeInTheDocument()
    expect(screen.getByText('Recusado 2')).toBeInTheDocument()
  })

  it.each([
    ['a suggestion', 'Recusado 2', 2, 2],
    ['a possible duplicate', 'Recusado 3', 3, 3],
  ])('compares the covers of %s offering only the undo', async (_, title, idSuggestion, covers) => {
    renderPage()
    await screen.findByText(title)

    await userEvent.click(screen.getByRole('button', { name: `Comparar capas de ${title}` }))
    const dialog = within(screen.getByRole('dialog', { name: 'Comparar capas' }))
    expect(dialog.getAllByRole('img')).toHaveLength(covers)
    expect(dialog.queryByRole('button', { name: 'Aceitar' })).not.toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: 'Recusar' })).not.toBeInTheDocument()

    await userEvent.click(dialog.getByRole('button', { name: 'Desfazer' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(api.restoreCoverSuggestion).toHaveBeenCalledWith(idSuggestion))
  })

  it('lists a suggestion dismissed after the tab was already loaded', async () => {
    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({ suggestions: [{ ...newest, decidedAt: null }], conflicts: [] })
    vi.mocked(api.fetchDismissedCoverSuggestions).mockResolvedValue(NOTHING)
    renderPage()
    await screen.findByText('Nenhuma sugestão recusada')
    await userEvent.click(screen.getByRole('tab', { name: 'Pendentes' }))
    await screen.findByText('Recusado 2')
    vi.mocked(api.fetchDismissedCoverSuggestions).mockResolvedValue({ suggestions: [newest], conflicts: [] })

    await userEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    await screen.findByText('Nenhuma sugestão pendente')
    await userEvent.click(screen.getByRole('tab', { name: 'Recusadas' }))

    expect(await screen.findByText('Recusado 2')).toBeInTheDocument()
  })

  it('shows loading, then the error with a retry', async () => {
    vi.mocked(api.fetchDismissedCoverSuggestions).mockRejectedValueOnce(new Error('Network Error'))
    renderPage()
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true')

    await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }))

    expect(await screen.findByText('Recusado 1')).toBeInTheDocument()
  })
})
