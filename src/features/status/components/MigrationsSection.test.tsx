import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MigrationsSection } from './MigrationsSection'
import * as api from '../services/api'
import { renderWithProviders } from '../../../test/renderWithProviders'

vi.mock('../services/api')

const PENDING = [{ name: '1760000000000_add-x', path: 'src/infra/migrations/1760000000000_add-x.cjs', timestamp: 1760000000000 }]

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(api.fetchPendingMigrations).mockResolvedValue(PENDING)
})

describe('MigrationsSection', () => {
  it('only lists the pending migrations: manager-mangas applies them when it starts', async () => {
    renderWithProviders(<MigrationsSection />)

    expect(await screen.findByText('1760000000000_add-x')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says when nothing is pending', async () => {
    vi.mocked(api.fetchPendingMigrations).mockResolvedValue([])
    renderWithProviders(<MigrationsSection />)

    expect(await screen.findByText('Nenhuma migration pendente')).toBeInTheDocument()
  })

  it('shows the error body when the list fails', async () => {
    vi.mocked(api.fetchPendingMigrations).mockRejectedValue({ isAxiosError: true, response: { data: 'Something broke!' }, message: 'x' })
    renderWithProviders(<MigrationsSection />)

    expect(await screen.findByText('Não foi possível listar as migrations: Something broke!')).toBeInTheDocument()
  })
})
