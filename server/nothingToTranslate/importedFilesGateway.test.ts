// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeSonarrApi, type FakeSonarrOptions } from '../test/FakeSonarrApi.js'
import { FetchImportedFilesGateway, RecycleBinOffError } from './importedFilesGateway.js'

let sonarr: FakeSonarrApi | undefined

afterEach(async () => {
  await sonarr?.close()
  sonarr = undefined
})

async function gatewayFor(options: FakeSonarrOptions) {
  sonarr = await FakeSonarrApi.start(options)
  return new FetchImportedFilesGateway({ url: sonarr.url, apiKey: 'k3y-abc' })
}

const SINCE = new Date('2026-12-30T12:00:00Z')
const PATH = '/tv/Chuhai Lips/Season 1/Chuhai Lips - S01E03.mkv'
const series = { id: 217, title: 'Chuhai Lips', sortTitle: 'chuhai lips', year: 2026, status: 'continuing', monitored: true, seasons: [] }
const episode = { id: 30, seasonNumber: 1, episodeNumber: 3, title: 'T', hasFile: true, monitored: true, episodeFileId: 900 }
const file = { id: 900, seriesId: 217, size: 1, path: PATH, sceneName: '[ToonsHub] Chuhai Lips - 03 (OV)', dateAdded: '2026-12-31T09:00:00Z', mediaInfo: { audioLanguages: 'eng', subtitles: '' } }

describe('FetchImportedFilesGateway', () => {
  it('lists the files imported since a date with their episodes and tracks', async () => {
    const old = { ...file, id: 800, dateAdded: '2026-12-30T11:59:59Z' }
    const orphan = { ...file, id: 700 }
    const gateway = await gatewayFor({ series: [series], episodes: [episode, { ...episode, id: 31, episodeFileId: 800 }], episodeFiles: [old, file, orphan] })
    expect(await gateway.listFilesSince(217, SINCE)).toEqual([{
      id: 900, seriesId: 217, seriesTitle: 'Chuhai Lips', path: PATH, release: '[ToonsHub] Chuhai Lips - 03 (OV)', subtitles: [],
      episodes: [{ id: 30, seasonNumber: 1, episodeNumber: 3 }], monitored: true,
    }])
  })

  it('asks nothing else when no file is recent', async () => {
    const gateway = await gatewayFor({ series: [series], episodeFiles: [{ ...file, dateAdded: '2026-12-01T00:00:00Z' }] })
    expect(await gateway.listFilesSince(217, SINCE)).toEqual([])
    expect(sonarr!.requests.map(({ url }) => url)).toEqual(['/api/v3/episodefile?seriesId=217'])
  })

  it('splits the tracks, and keeps "not read yet" apart from "none"', async () => {
    const files = [{ ...file, mediaInfo: { subtitles: 'eng/por' } }, { ...file, id: 901, sceneName: undefined, mediaInfo: undefined }]
    const gateway = await gatewayFor({ series: [series], episodes: [episode, { ...episode, id: 31, episodeFileId: 901 }], episodeFiles: files })
    expect(await gateway.listFilesSince(217, SINCE)).toMatchObject([{ subtitles: ['eng', 'por'] }, { subtitles: null, release: 'Chuhai Lips - S01E03.mkv' }])
  })

  it('an unmonitored series or episode makes the file unmonitored', async () => {
    const offSeries = await gatewayFor({ series: [{ ...series, monitored: false }], episodes: [episode], episodeFiles: [file] })
    expect(await offSeries.listFilesSince(217, SINCE)).toMatchObject([{ monitored: false }])
    await sonarr!.close()
    const offEpisode = await gatewayFor({ series: [series], episodes: [{ ...episode, monitored: false }], episodeFiles: [file] })
    expect(await offEpisode.listFilesSince(217, SINCE)).toMatchObject([{ monitored: false }])
  })

  it('lists the names in the folder of a video', async () => {
    const gateway = await gatewayFor({ folders: { '/tv/Chuhai Lips/Season 1/': ['a.mkv', 'a.en.srt'] } })
    expect(await gateway.listFolderOf(PATH)).toEqual(['a.mkv', 'a.en.srt'])
    expect(sonarr!.requests[0].url).toBe('/api/v3/filesystem?path=%2Ftv%2FChuhai+Lips%2FSeason+1%2F&includeFiles=true')
  })

  it('reads the history of a series', async () => {
    const history = [{ id: 10, episodeId: 30, eventType: 'grabbed', sourceTitle: 'OV', downloadId: 'H', data: { guid: 'g' } }]
    const gateway = await gatewayFor({ history })
    expect(await gateway.readSeriesHistory(217)).toEqual(history)
    expect(sonarr!.requests[0].url).toBe('/api/v3/history/series?seriesId=217')
  })

  it('says whether a file is still there', async () => {
    const gateway = await gatewayFor({ episodeFiles: [file] })
    expect([await gateway.hasFile(900), await gateway.hasFile(1)]).toEqual([true, false])
  })

  it('marks a grab as failed', async () => {
    const gateway = await gatewayFor({})
    await gateway.markGrabFailed(10)
    expect(sonarr!.writes).toMatchObject([{ method: 'POST', url: '/api/v3/history/failed/10' }])
  })

  it('recycles a file only with the recycle bin on', async () => {
    const on = await gatewayFor({ mediaManagement: { recycleBin: '/tv/.lixeira', autoUnmonitorPreviouslyDownloadedEpisodes: false } })
    await on.assertRecycleBin()
    await on.recycleFile(900, [30])
    expect(sonarr!.writes).toMatchObject([{ method: 'DELETE', url: '/api/v3/episodefile/900' }])
    await sonarr!.close()

    for (const recycleBin of ['', '  ', undefined]) {
      const off = await gatewayFor({ mediaManagement: { recycleBin, autoUnmonitorPreviouslyDownloadedEpisodes: false } })
      await expect(off.assertRecycleBin()).rejects.toThrow(RecycleBinOffError)
      await expect(off.recycleFile(900, [30])).rejects.toThrow('A Lixeira do Sonarr está desligada')
      expect(sonarr!.writes).toEqual([])
      await sonarr!.close()
    }
  })

  it('monitors the episodes again when Sonarr unmonitors deleted ones', async () => {
    const gateway = await gatewayFor({ mediaManagement: { recycleBin: '/tv/.lixeira', autoUnmonitorPreviouslyDownloadedEpisodes: true } })
    await gateway.recycleFile(900, [30])
    expect(sonarr!.writes).toMatchObject([{ method: 'DELETE' }, { method: 'PUT', url: '/api/v3/episode/monitor', body: { episodeIds: [30], monitored: true } }])
  })

  it.each([
    [{ autoRedownloadFailed: true, autoRedownloadFailedFromInteractiveSearch: true }, true],
    [{ autoRedownloadFailed: true, autoRedownloadFailedFromInteractiveSearch: false }, false],
    [{ autoRedownloadFailed: false, autoRedownloadFailedFromInteractiveSearch: true }, false],
  ])('knows whether Sonarr searches again by itself: %j', async (downloadClient, expected) => {
    const gateway = await gatewayFor({ downloadClient })
    expect(await gateway.searchesAfterFailure()).toBe(expected)
  })
})
