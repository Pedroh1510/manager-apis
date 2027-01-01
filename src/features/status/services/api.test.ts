import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mangasHttp } from '../../../lib/http'
import { fetchPendingMigrations } from './api'

vi.mock('../../../lib/http', () => ({ mangasHttp: { get: vi.fn() } }))

beforeEach(() => vi.clearAllMocks())

describe('migrations endpoint', () => {
  it('GET /migrations on the mangas API', async () => {
    vi.mocked(mangasHttp.get).mockResolvedValue({ data: [{ name: 'a' }] })

    expect(await fetchPendingMigrations()).toEqual([{ name: 'a' }])
    expect(mangasHttp.get).toHaveBeenCalledWith('/migrations')
  })
})
