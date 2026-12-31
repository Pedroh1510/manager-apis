import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SuggestionsPage } from './SuggestionsPage'
import * as api from '../services/api'
import { renderWithProviders } from '../../../test/renderWithProviders'
import type { CoverSuggestion, CoverSuggestionConflict } from '../services/types'

vi.mock('../services/api')

const API = import.meta.env.VITE_MANGAS_API_URL

function suggestion(idSuggestion: number, overrides: Partial<CoverSuggestion> = {}): CoverSuggestion {
  return {
    idSuggestion,
    idManga: 7,
    title: 'Solo Leveling',
    idPlugin: 'nexustoons',
    idMangaPlugin: `item-${idSuggestion}`,
    titlePlugin: `Candidato ${idSuggestion}`,
    score: 0.913,
    band: 'strong',
    titleSimilarity: 0,
    ...overrides,
  }
}

const conflict: CoverSuggestionConflict = {
  ...suggestion(30, { titlePlugin: 'Duplicado', band: 'possible', score: 0.85 }),
  conflictIdManga: 12,
  conflictTitle: 'Nivelamento Solo',
}

function renderPage() {
  return renderWithProviders(<SuggestionsPage />, { route: '/mangas/sugestoes' })
}

const cards = () => screen.queryAllByTestId('suggestion')
const cardTitled = (title: string) => {
  const card = cards().find((element) => within(element).queryByText(title))
  if (!card) throw new Error(`no suggestion card titled ${title}`)
  return within(card)
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.fetchPlugins).mockResolvedValue([
    { id: 'nexustoons', name: 'Nexus Toons' },
    { id: 'mangeek', name: 'Mangeek' },
  ] as never)
  vi.mocked(api.acceptCoverSuggestion).mockResolvedValue()
  vi.mocked(api.dismissCoverSuggestion).mockResolvedValue()
})

describe('SuggestionsPage', () => {
  it('lists suggestions grouped by manga with both covers', async () => {
    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({
      suggestions: [suggestion(1), suggestion(2, { band: 'possible', score: 0.85, idMangaPlugin: 'pico/marcial' })],
      conflicts: [],
    })
    renderPage()

    await screen.findByText('Candidato 1')
    expect(screen.getAllByTestId('suggestion-group')).toHaveLength(1)
    expect(screen.getByRole('img', { name: 'Capa de Solo Leveling' })).toHaveAttribute('src', `${API}/mangas/adm/7/cover`)
    expect(screen.getByRole('img', { name: 'Capa de Candidato 2' })).toHaveAttribute(
      'src',
      `${API}/mangas/nexustoons/cover/${encodeURIComponent('pico/marcial')}`,
    )
    const first = cardTitled('Candidato 1')
    expect(first.getByText('91%')).toBeInTheDocument()
    expect(first.getByText('Forte')).toBeInTheDocument()
    expect(await first.findByText('Nexus Toons')).toBeInTheDocument()
    expect(cardTitled('Candidato 2').getByText('Possível')).toBeInTheDocument()
  })

  it('accepting removes every suggestion of that manga and connector', async () => {
    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({
      suggestions: [suggestion(1), suggestion(2), suggestion(3, { idPlugin: 'mangeek', titlePlugin: 'Outro conector' })],
      conflicts: [],
    })
    renderPage()
    await screen.findByText('Candidato 1')

    fireEvent.click(cardTitled('Candidato 1').getByRole('button', { name: 'Aceitar' }))

    await waitFor(() => expect(screen.queryByText('Candidato 1')).not.toBeInTheDocument())
    expect(api.acceptCoverSuggestion).toHaveBeenCalledWith(1)
    expect(screen.queryByText('Candidato 2')).not.toBeInTheDocument()
    expect(screen.getByText('Outro conector')).toBeInTheDocument()
  })

  it('dismissing removes only that suggestion', async () => {
    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({ suggestions: [suggestion(1), suggestion(2)], conflicts: [] })
    renderPage()
    await screen.findByText('Candidato 1')

    fireEvent.click(cardTitled('Candidato 1').getByRole('button', { name: 'Recusar' }))

    await waitFor(() => expect(screen.queryByText('Candidato 1')).not.toBeInTheDocument())
    expect(api.dismissCoverSuggestion).toHaveBeenCalledWith(1)
    expect(screen.getByText('Candidato 2')).toBeInTheDocument()
  })

  it('keeps the suggestion and shows the api error', async () => {
    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({ suggestions: [suggestion(1), suggestion(2)], conflicts: [] })
    vi.mocked(api.acceptCoverSuggestion).mockRejectedValue({
      response: { status: 409, data: { message: 'Suggestion is not pending' } },
    })
    vi.mocked(api.dismissCoverSuggestion).mockRejectedValue({
      response: { status: 500, data: 'Something broke!' },
    })
    renderPage()
    await screen.findByText('Candidato 1')

    fireEvent.click(cardTitled('Candidato 1').getByRole('button', { name: 'Aceitar' }))
    expect(await screen.findByText('Suggestion is not pending')).toBeInTheDocument()
    fireEvent.click(cardTitled('Candidato 2').getByRole('button', { name: 'Recusar' }))
    expect(await screen.findByText('Something broke!')).toBeInTheDocument()

    expect(screen.getByText('Candidato 1')).toBeInTheDocument()
    expect(screen.getByText('Candidato 2')).toBeInTheDocument()
  })

  it('shows loading and empty states', async () => {
    vi.mocked(api.fetchCoverSuggestions).mockReturnValueOnce(new Promise(() => {}))
    const { unmount } = renderPage()
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getAllByTestId('placeholder-row').length).toBeGreaterThan(0)
    unmount()

    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({ suggestions: [], conflicts: [] })
    renderPage()
    expect(await screen.findByText('Nenhuma sugestão pendente')).toBeInTheDocument()
  })

  it('shows conflicts as possible duplicates without accept', async () => {
    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({ suggestions: [], conflicts: [conflict] })
    renderPage()

    const section = within(await screen.findByRole('region', { name: 'Possíveis duplicatas' }))
    expect(section.getByRole('link', { name: 'Nivelamento Solo' })).toHaveAttribute('href', '/mangas/12')
    expect(section.getByRole('button', { name: 'Recusar' })).toBeInTheDocument()
    expect(section.queryByRole('button', { name: 'Aceitar' })).not.toBeInTheDocument()
  })

  it('shows what made each suggestion appear', async () => {
    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue({
      suggestions: [
        suggestion(1, { origin: 'cover' }),
        suggestion(2, { origin: 'title', score: null, titleSimilarity: 0.94 }),
        suggestion(3, { origin: 'both' }),
      ],
      conflicts: [{ ...conflict, origin: 'cover' }],
    })
    renderPage()
    await screen.findByText('Candidato 1')

    expect(cardTitled('Candidato 1').getByText('Capa')).toBeInTheDocument()
    expect(cardTitled('Candidato 2').getByText('Título')).toBeInTheDocument()
    expect(cardTitled('Candidato 2').getByText('94%')).toBeInTheDocument()
    expect(cardTitled('Candidato 3').getByText('Capa + título')).toBeInTheDocument()
    expect(cardTitled('Duplicado').getByText('Capa')).toBeInTheDocument()
  })

  it('retries after a failed load', async () => {
    vi.mocked(api.fetchCoverSuggestions)
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce({ suggestions: [suggestion(1)], conflicts: [] })
    renderPage()

    const retry = await screen.findByRole('button', { name: 'Tentar de novo' })
    expect(screen.getByText(/Network Error/)).toBeInTheDocument()
    fireEvent.click(retry)

    expect(await screen.findByText('Candidato 1')).toBeInTheDocument()
    expect(api.fetchCoverSuggestions).toHaveBeenCalledTimes(2)
  })
})

describe('SuggestionsPage cover comparison', () => {
  const cover = (name: string) => screen.getByRole('button', { name: `Comparar capas de ${name}` })

  async function openComparison(name: string, response: { suggestions: CoverSuggestion[]; conflicts: CoverSuggestionConflict[] }) {
    vi.mocked(api.fetchCoverSuggestions).mockResolvedValue(response)
    renderPage()
    await screen.findByText('Nexus Toons')
    await userEvent.click(cover(name))
    return within(screen.getByRole('dialog', { name: 'Comparar capas' }))
  }
  const openSuggestion = () => openComparison('Candidato 1', { suggestions: [suggestion(1)], conflicts: [] })
  const openConflict = () => openComparison('Duplicado', { suggestions: [], conflicts: [conflict] })
  const srcs = (dialog: ReturnType<typeof within>) => dialog.getAllByRole('img').map((img: HTMLElement) => img.getAttribute('src'))

  it('shows the registered and the catalog cover in real size with the suggestion data', async () => {
    const dialog = await openSuggestion()

    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    expect(srcs(dialog)).toEqual([`${API}/mangas/adm/7/cover`, `${API}/mangas/nexustoons/cover/item-1`])
    for (const img of dialog.getAllByRole('img')) {
      expect(img).toHaveAttribute('width', '300')
      expect(img).toHaveAttribute('height', '420')
    }
    for (const text of ['Solo Leveling', 'Candidato 1', 'Nexus Toons', '91%', 'Forte']) {
      expect(dialog.getByText(text)).toBeInTheDocument()
    }
  })

  it('shows the initials when a cover fails', async () => {
    const dialog = await openSuggestion()

    fireEvent.error(dialog.getByRole('img', { name: 'Capa de Solo Leveling' }))

    expect(dialog.getByText('SL')).toBeInTheDocument()
  })

  it.each([
    ['Aceitar', api.acceptCoverSuggestion, api.dismissCoverSuggestion],
    ['Recusar', api.dismissCoverSuggestion, api.acceptCoverSuggestion],
  ])('%s runs the action and closes', async (label, called, notCalled) => {
    const dialog = await openSuggestion()

    await userEvent.click(dialog.getByRole('button', { name: label }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(called).toHaveBeenCalledWith(1))
    expect(notCalled).not.toHaveBeenCalled()
  })

  it.each([
    ['Esc', () => userEvent.keyboard('{Escape}')],
    ['a click outside', () => userEvent.click(screen.getByTestId('compare-overlay'))],
    ['the close button', () => userEvent.click(screen.getByRole('button', { name: 'Fechar comparação' }))],
  ])('%s closes without deciding and gives focus back to the cover', async (_, close) => {
    await openSuggestion()

    await close()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(cover('Candidato 1')).toHaveFocus()
    expect(api.acceptCoverSuggestion).not.toHaveBeenCalled()
    expect(api.dismissCoverSuggestion).not.toHaveBeenCalled()
  })

  it('stays open on a click inside', async () => {
    const dialog = await openSuggestion()

    await userEvent.click(dialog.getByRole('img', { name: 'Capa de Candidato 1' }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('keeps keyboard focus inside the dialog', async () => {
    const dialog = await openSuggestion()
    const first = dialog.getByRole('button', { name: 'Fechar comparação' })
    const last = dialog.getByRole('button', { name: 'Aceitar' })
    expect(first).toHaveFocus()

    await userEvent.tab({ shift: true })
    expect(last).toHaveFocus()
    await userEvent.tab()
    expect(first).toHaveFocus()

    await userEvent.click(dialog.getByText('91%'))
    await userEvent.tab({ shift: true })
    expect(last).toHaveFocus()
  })

  it('shows three covers and no accept for a possible duplicate', async () => {
    const dialog = await openConflict()

    expect(srcs(dialog)).toEqual([
      `${API}/mangas/adm/7/cover`,
      `${API}/mangas/nexustoons/cover/item-30`,
      `${API}/mangas/adm/12/cover`,
    ])
    expect(dialog.getByText('Nivelamento Solo')).toBeInTheDocument()
    expect(dialog.queryByRole('button', { name: 'Aceitar' })).not.toBeInTheDocument()

    await userEvent.click(dialog.getByRole('button', { name: 'Recusar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(api.dismissCoverSuggestion).toHaveBeenCalledWith(30))
  })

  const LINK_REFERENCE = {
    origin: 'cover',
    coverReferenceType: 'link',
    coverReferenceIdPlugin: 'mangeek',
    coverReferenceIdMangaPlugin: 'solo/leveling',
  } as const
  const LINK_COVER = `${API}/mangas/mangeek/cover/${encodeURIComponent('solo/leveling')}`
  const openWith = (overrides: Partial<CoverSuggestion>) =>
    openComparison('Candidato 1', { suggestions: [suggestion(1, overrides)], conflicts: [] })

  it('shows the connector cover that matched instead of the fixed one', async () => {
    const dialog = await openWith(LINK_REFERENCE)

    expect(srcs(dialog)).toEqual([LINK_COVER, `${API}/mangas/nexustoons/cover/item-1`])
    expect(dialog.getByText('Capa do Mangeek')).toBeInTheDocument()
    expect(dialog.queryByText('Referência não registrada')).not.toBeInTheDocument()
  })

  const DISABLED_WARNING = 'capa do conector desligado não disponível'
  const GENERIC_WARNING = 'capa de referência não disponível'
  const failReference = (dialog: ReturnType<typeof within>) =>
    fireEvent.error(dialog.getByRole('img', { name: 'Capa de Solo Leveling' }))

  it.each([
    ['the connector is off', false, DISABLED_WARNING],
    ['the connector is on', true, GENERIC_WARNING],
    ['the connector state is unknown', undefined, GENERIC_WARNING],
  ])('shows the manga cover with a warning when the reference fails and %s', async (_, enabled, warning) => {
    vi.mocked(api.fetchPlugins).mockResolvedValue([
      { id: 'nexustoons', name: 'Nexus Toons' },
      { id: 'mangeek', name: 'Mangeek', enabled },
    ])
    const dialog = await openWith(LINK_REFERENCE)
    expect(dialog.queryByText(warning)).not.toBeInTheDocument()

    failReference(dialog)

    expect(srcs(dialog)).toEqual([`${API}/mangas/adm/7/cover`, `${API}/mangas/nexustoons/cover/item-1`])
    expect(dialog.getByText(warning)).toBeInTheDocument()
    expect(dialog.getByText('Capa do mangá')).toBeInTheDocument()
    expect(dialog.queryByText('Capa do Mangeek')).not.toBeInTheDocument()
  })

  it('keeps the warning next to the initials when the manga cover fails too', async () => {
    const dialog = await openWith(LINK_REFERENCE)

    failReference(dialog)
    failReference(dialog)

    expect(dialog.getByText('SL')).toBeInTheDocument()
    expect(dialog.getByText(GENERIC_WARNING)).toBeInTheDocument()
  })

  it.each([
    ['the manga cover matched', { origin: 'cover', coverReferenceType: 'manga' }],
    ['only the title matched', { origin: 'title', score: null, coverReferenceType: null }],
  ] as const)('shows the fixed cover without a warning when %s', async (_, overrides) => {
    const dialog = await openWith(overrides)

    expect(srcs(dialog)[0]).toBe(`${API}/mangas/adm/7/cover`)
    expect(dialog.getByText('Capa do mangá')).toBeInTheDocument()
    expect(dialog.queryByText('Referência não registrada')).not.toBeInTheDocument()
  })

  it('warns when an older suggestion has no reference', async () => {
    const dialog = await openSuggestion()

    expect(srcs(dialog)[0]).toBe(`${API}/mangas/adm/7/cover`)
    expect(dialog.getByText('Referência não registrada')).toBeInTheDocument()
    expect(dialog.queryByRole('region', { name: 'Títulos comparados' })).not.toBeInTheDocument()
  })

  it('shows the compared titles with their similarity', async () => {
    const dialog = await openWith({ ...LINK_REFERENCE, referenceTitle: 'Ore dake Level Up', matchedTitle: 'Level Up Sozinho', titleSimilarity: 0.42 })

    const titles = within(dialog.getByRole('region', { name: 'Títulos comparados' }))
    for (const text of ['Ore dake Level Up', 'Level Up Sozinho', '42%']) {
      expect(titles.getByText(text)).toBeInTheDocument()
    }
  })

  it('puts the matched reference first in a possible duplicate', async () => {
    const dialog = await openComparison('Duplicado', { suggestions: [], conflicts: [{ ...conflict, ...LINK_REFERENCE }] })

    expect(srcs(dialog)).toEqual([LINK_COVER, `${API}/mangas/nexustoons/cover/item-30`, `${API}/mangas/adm/12/cover`])
  })
})
