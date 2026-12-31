import { afterEach, describe, expect, it, vi } from 'vitest'
import { serverHttp } from '../../../lib/http'
import { deleteEpisodeFile, deleteSeasonFiles, deleteSeries, fetchLanguageMode, fetchMissing, setLanguageMode } from './api'

afterEach(() => vi.restoreAllMocks())

describe('language mode requests', () => {
  const saved = { mode: 'dubbed', warning: null, canRetry: false }

  it('reads the mode of a series', async () => {
    const get = vi.spyOn(serverHttp, 'get').mockResolvedValue({ data: saved })
    expect(await fetchLanguageMode(7)).toEqual(saved)
    expect(get).toHaveBeenCalledWith('/language-mode/series/7')
  })

  it('sends the mode and resolves to the saved state', async () => {
    const put = vi.spyOn(serverHttp, 'put').mockResolvedValue({ data: saved })
    expect(await setLanguageMode(7, 'dubbed')).toEqual(saved)
    expect(put).toHaveBeenCalledWith('/language-mode/series/7', { mode: 'dubbed' })
  })
})

describe('missing episodes request', () => {
  it('sends the name only when there is one', async () => {
    const get = vi.spyOn(serverHttp, 'get').mockResolvedValue({ data: {} })
    await fetchMissing(2, '')
    await fetchMissing(1, 'inazuma')
    expect(get.mock.calls).toEqual([
      ['/sonarr/missing', { params: { page: 2 } }],
      ['/sonarr/missing', { params: { page: 1, nome: 'inazuma' } }],
    ])
  })
})

describe('delete requests', () => {
  it('sends the target and keepMonitored', async () => {
    const remove = vi.spyOn(serverHttp, 'delete').mockResolvedValue({ data: '' })
    await deleteEpisodeFile(11, false)
    await deleteSeasonFiles(1, 2, true)
    await deleteSeries(1)
    expect(remove.mock.calls).toEqual([
      ['/sonarr/episodes/11/file', { params: { keepMonitored: false } }],
      ['/sonarr/series/1/seasons/2/files', { params: { keepMonitored: true } }],
      ['/sonarr/series/1'],
    ])
  })
})
