import { afterEach, describe, expect, it, vi } from 'vitest'
import { serverHttp } from '../../../lib/http'
import { addSeries, deleteEpisodeFile, deleteSeasonFiles, deleteSeries, fetchLanguageMode, fetchMissing, fetchSeriesQueue, fetchSeriesSubtitles, setLanguageMode, translateEpisode } from './api'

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

describe('add series request', () => {
  it('sends the choices and resolves to the id and the warning', async () => {
    const added = { id: 7, warning: 'Lingarr indisponível', willRetry: true }
    const post = vi.spyOn(serverHttp, 'post').mockResolvedValue({ data: added })
    const input = { tvdbId: 1, resolution: 'hd', languageMode: 'translated', rootFolderPath: '/tv', seriesType: 'anime', monitor: 'all', searchForMissingEpisodes: true } as const
    expect(await addSeries(input)).toEqual(added)
    expect(post).toHaveBeenCalledWith('/sonarr/series', input)
  })
})

describe('series queue request', () => {
  it('reads the downloads of a series', async () => {
    const downloads = [{ episodeId: 11, state: 'queued', progress: 0 }]
    const get = vi.spyOn(serverHttp, 'get').mockResolvedValue({ data: downloads })
    expect(await fetchSeriesQueue(7)).toEqual(downloads)
    expect(get).toHaveBeenCalledWith('/sonarr/series/7/queue')
  })
})

describe('missing episodes request', () => {
  it('sends only the filters that are on', async () => {
    const get = vi.spyOn(serverHttp, 'get').mockResolvedValue({ data: {} })
    await fetchMissing(2, { name: '', onlyWithoutRelease: false, sort: '' })
    await fetchMissing(1, { name: 'inazuma', onlyWithoutRelease: false, sort: '' })
    await fetchMissing(1, { name: '', onlyWithoutRelease: true, sort: 'busca-antiga' })
    expect(get.mock.calls).toEqual([
      ['/sonarr/missing', { params: { page: 2 } }],
      ['/sonarr/missing', { params: { page: 1, nome: 'inazuma' } }],
      ['/sonarr/missing', { params: { page: 1, semLancamento: 1, ordem: 'busca-antiga' } }],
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

describe('episode subtitle requests', () => {
  it('reads the subtitles of a series', async () => {
    const answer = { episodes: [], summary: { withPortuguese: 0, total: 0, nothingToTranslate: null }, warnings: [] }
    const get = vi.spyOn(serverHttp, 'get').mockResolvedValue({ data: answer })
    expect(await fetchSeriesSubtitles(7)).toEqual(answer)
    expect(get).toHaveBeenCalledWith('/episode-subtitles/series/7')
  })

  it('asks for the translation of one episode', async () => {
    const post = vi.spyOn(serverHttp, 'post').mockResolvedValue({})
    await translateEpisode(7, 31)
    expect(post).toHaveBeenCalledWith('/episode-subtitles/series/7/episodes/31/translate')
  })
})
