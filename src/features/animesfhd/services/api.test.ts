import { beforeEach, describe, expect, it, vi } from 'vitest'
import { serverHttp } from '../../../lib/http'
import { deleteSeriesLink, fetchLinkPreview, fetchSeriesLink, fetchSiteDownloads, requestDownload, saveSeriesLink, searchEntries, stopDownloads } from './api'

vi.mock('../../../lib/http', () => ({ serverHttp: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() } }))

beforeEach(() => {
  for (const method of ['get', 'put', 'post', 'delete'] as const) vi.mocked(serverHttp[method]).mockReset().mockResolvedValue({ data: { link: null } })
})

describe('animesfhd api', () => {
  it('reads from the server, never from the site', async () => {
    await searchEntries('duke')
    await fetchLinkPreview(7, 'afhd:1')
    await fetchSeriesLink(7)
    await fetchSiteDownloads(7)
    expect(vi.mocked(serverHttp.get).mock.calls).toEqual([
      ['/animesfhd/search', { params: { q: 'duke' } }],
      ['/animesfhd/series/7/preview', { params: { entryId: 'afhd:1' } }],
      ['/animesfhd/series/7/link'],
      ['/animesfhd/series/7/downloads'],
    ])
  })

  it('writes the link and the queue', async () => {
    await saveSeriesLink(7, 'afhd:1')
    await deleteSeriesLink(7)
    await requestDownload(7, { allMissing: true })
    await stopDownloads(7)
    expect(serverHttp.put).toHaveBeenCalledWith('/animesfhd/series/7/link', { entryId: 'afhd:1' })
    expect(serverHttp.post).toHaveBeenCalledWith('/animesfhd/series/7/downloads', { allMissing: true })
    expect(vi.mocked(serverHttp.delete).mock.calls).toEqual([['/animesfhd/series/7/link'], ['/animesfhd/series/7/downloads']])
  })
})
