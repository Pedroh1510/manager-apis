import { beforeEach, describe, expect, it, vi } from 'vitest'
import { serverHttp } from '../../../lib/http'
import { deleteSeriesLink, fetchDownloadsOverview, fetchLinkPreview, fetchSeriesLink, fetchSiteDownloads, requestDownload, saveSeriesLink, searchEntries, SITE_TIMEOUT_MS, stopDownloads } from './api'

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
    await fetchDownloadsOverview()
    expect(vi.mocked(serverHttp.get).mock.calls).toEqual([
      ['/animesfhd/search', { params: { q: 'duke' }, timeout: SITE_TIMEOUT_MS }],
      ['/animesfhd/series/7/preview', { params: { entryId: 'afhd:1' }, timeout: SITE_TIMEOUT_MS }],
      ['/animesfhd/series/7/link'],
      ['/animesfhd/series/7/downloads'],
      ['/animesfhd/downloads'],
    ])
  })

  it('asks for a fresh answer only when told to', async () => {
    await searchEntries('duke', { refresh: true })
    await fetchLinkPreview(7, 'afhd:1', { refresh: true })
    expect(vi.mocked(serverHttp.get).mock.calls.map(([, config]) => config?.params)).toEqual([{ q: 'duke', refresh: true }, { entryId: 'afhd:1', refresh: true }])
  })

  it('writes the link and the queue', async () => {
    await saveSeriesLink(7, 'afhd:1')
    await deleteSeriesLink(7)
    await requestDownload(7, { allMissing: true })
    await stopDownloads(7)
    expect(serverHttp.put).toHaveBeenCalledWith('/animesfhd/series/7/link', { entryId: 'afhd:1' }, { timeout: SITE_TIMEOUT_MS })
    expect(serverHttp.post).toHaveBeenCalledWith('/animesfhd/series/7/downloads', { allMissing: true }, { timeout: SITE_TIMEOUT_MS })
    expect(vi.mocked(serverHttp.delete).mock.calls).toEqual([['/animesfhd/series/7/link'], ['/animesfhd/series/7/downloads']])
  })
})
