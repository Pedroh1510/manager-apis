import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useGoBack } from './useGoBack'
import { renderWithProviders } from '../../../test/renderWithProviders'

function Probe() {
  return <button onClick={useGoBack()}>voltar</button>
}

describe('useGoBack', () => {
  it('goes back one entry, keeping its query, when there is in-app history', () => {
    renderWithProviders(<Probe />, { route: '/sonarr/1', history: ['/status', '/anime/temporadas?ano=2026&sonarr=falta'] })
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByTestId('location')).toHaveTextContent('/anime/temporadas?ano=2026&sonarr=falta')
  })

  it('goes to the library when the page was opened by a direct link', () => {
    renderWithProviders(<Probe />, { route: '/sonarr/1' })
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/sonarr$/)
  })
})
