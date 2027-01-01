import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rssHttp } from '../../../lib/http'
import { createNyaaName, deleteNyaaName, fetchNyaaNames, previewNyaaName } from './api'

vi.mock('../../../lib/http', () => ({ rssHttp: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }))

const NAME = { id: 5, name: 'Hitozuma no Kuchibiru', tvdbId: 123, seriesTitle: 'Chuhai Lips' }

beforeEach(() => vi.resetAllMocks())

describe('nyaa names api', () => {
  it('lists the names of one series', async () => {
    vi.mocked(rssHttp.get).mockResolvedValue({ data: [NAME] })
    expect(await fetchNyaaNames(123)).toEqual([NAME])
    expect(rssHttp.get).toHaveBeenCalledWith('/adm/nyaa-names', { params: { tvdbId: 123 } })
  })

  it('previews a name', async () => {
    const preview = { total: 1, examples: ['[WF] Hitozuma no Kuchibiru - 01'] }
    vi.mocked(rssHttp.get).mockResolvedValue({ data: preview })
    expect(await previewNyaaName('Hitozuma no Kuchibiru')).toEqual(preview)
    expect(rssHttp.get).toHaveBeenCalledWith('/adm/nyaa-names/preview', { params: { name: 'Hitozuma no Kuchibiru' } })
  })

  it('creates a name', async () => {
    const input = { name: NAME.name, tvdbId: NAME.tvdbId, seriesTitle: NAME.seriesTitle }
    vi.mocked(rssHttp.post).mockResolvedValue({ data: NAME })
    expect(await createNyaaName(input)).toEqual(NAME)
    expect(rssHttp.post).toHaveBeenCalledWith('/adm/nyaa-names', input)
  })

  it('deletes a name by id', async () => {
    vi.mocked(rssHttp.delete).mockResolvedValue({ data: '' })
    await deleteNyaaName(5)
    expect(rssHttp.delete).toHaveBeenCalledWith('/adm/nyaa-names/5')
  })
})
