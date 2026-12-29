// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FetchSonarrGateway, SonarrEpisodeNotFoundError, SonarrGatewayError, SonarrNoFilesError, SonarrNotFoundError } from './sonarrGateway.js'
import { FakeSonarrApi, type FakeSonarrOptions } from '../test/FakeSonarrApi.js'
import type { RawEpisode, RawSeries } from './seriesDetail.js'

let sonarr: FakeSonarrApi | undefined

afterEach(async () => {
  await sonarr?.close()
  sonarr = undefined
})

const wire: RawSeries = { id: 1, title: 'The Wire', sortTitle: 'wire', year: 2002, status: 'ended', seasons: [{ seasonNumber: 1 }, { seasonNumber: 2 }] }
const episode = (id: number, seasonNumber: number, episodeFileId = 0): RawEpisode => ({
  id, seriesId: 1, seasonNumber, episodeNumber: id, title: `E${id}`, hasFile: episodeFileId > 0, monitored: true, episodeFileId,
})
/** 12 and 13 share one double-episode file; 14 has none; season 3 has no files at all. */
const episodes = [episode(11, 1, 501), episode(12, 1, 502), episode(13, 1, 502), episode(14, 1), episode(21, 2, 601), episode(31, 3)]

async function gatewayFor(options: FakeSonarrOptions = {}, timeoutMs?: number, deleteTimeoutMs?: number) {
  sonarr = await FakeSonarrApi.start({ series: [wire], episodes, ...options })
  return new FetchSonarrGateway({ url: sonarr.url, apiKey: 'k3y' }, timeoutMs, undefined, undefined, deleteTimeoutMs)
}

const writes = () => sonarr!.writes.map(({ method, url, body }) => ({ method, url, body }))
const unmonitor = (episodeIds: number[]) => ({ method: 'PUT', url: '/api/v3/episode/monitor', body: { episodeIds, monitored: false } })
const deleteFile = (id: number) => ({ method: 'DELETE', url: `/api/v3/episodefile/${id}`, body: undefined })
const deleteBulk = (episodeFileIds: number[]) => ({ method: 'DELETE', url: '/api/v3/episodefile/bulk', body: { episodeFileIds } })

describe('FetchSonarrGateway delete', () => {
  it('deletes the episode file and only then unmonitors the episode', async () => {
    const gateway = await gatewayFor()
    await gateway.deleteEpisodeFile(11, false)
    expect(writes()).toEqual([deleteFile(501), unmonitor([11])])
  })

  it('keepMonitored only deletes', async () => {
    const gateway = await gatewayFor()
    await gateway.deleteEpisodeFile(11, true)
    await gateway.deleteSeasonFiles(1, 2, true)
    expect(writes()).toEqual([deleteFile(501), deleteBulk([601])])
  })

  it('unmonitors every episode that lived in the deleted file', async () => {
    const gateway = await gatewayFor()
    await gateway.deleteEpisodeFile(12, false)
    expect(writes()).toEqual([deleteFile(502), unmonitor([12, 13])])
  })

  it('deletes the season files once each and unmonitors the episodes that had one', async () => {
    const gateway = await gatewayFor()
    await gateway.deleteSeasonFiles(1, 1, false)
    expect(writes()).toEqual([deleteBulk([501, 502]), unmonitor([11, 12, 13])])
  })

  it('a failed delete does not unmonitor', async () => {
    const gateway = await gatewayFor({ deleteStatus: 500 })
    await expect(gateway.deleteEpisodeFile(11, false)).rejects.toThrow(SonarrGatewayError)
    await expect(gateway.deleteSeasonFiles(1, 1, false)).rejects.toThrow(SonarrGatewayError)
    expect(writes()).toEqual([deleteFile(501), deleteBulk([501, 502])])
  })

  it('says the files are gone when only the unmonitor fails', async () => {
    const gateway = await gatewayFor({ monitorStatus: 500 })
    const failure = gateway.deleteEpisodeFile(11, false)
    await expect(failure).rejects.toThrow(SonarrGatewayError)
    await expect(failure).rejects.toThrow(/^arquivos apagados, mas os episódios continuam monitorados: Sonarr indisponível em /)
  })

  it('without files there is nothing to delete', async () => {
    const gateway = await gatewayFor()
    await expect(gateway.deleteEpisodeFile(14, false)).rejects.toThrow(new SonarrNoFilesError('episódio 14'))
    await expect(gateway.deleteSeasonFiles(1, 3, false)).rejects.toThrow(new SonarrNoFilesError('temporada 3 da série 1'))
    await expect(gateway.deleteEpisodeFile(99, false)).rejects.toThrow(SonarrEpisodeNotFoundError)
    expect(writes()).toEqual([])
  })

  it('deletes the series with its files and excludes it from import lists', async () => {
    const gateway = await gatewayFor()
    await gateway.deleteSeries(1)
    expect(writes()).toEqual([{ method: 'DELETE', url: '/api/v3/series/1?deleteFiles=true&addImportListExclusion=true', body: undefined }])
  })

  it('unknown series becomes not found', async () => {
    const gateway = await gatewayFor({ deleteStatus: 404 })
    await expect(gateway.deleteSeries(9)).rejects.toThrow(SonarrNotFoundError)
  })

  it('deletes have their own longer timeout, since the recycle bin may copy across disks', async () => {
    const gateway = await gatewayFor({ deleteDelayMs: 200 }, 100, 5000)
    await gateway.deleteSeasonFiles(1, 1, false)
    expect(writes()).toEqual([deleteBulk([501, 502]), unmonitor([11, 12, 13])])
    expect(new FetchSonarrGateway({ url: 'http://127.0.0.1:1', apiKey: 'k' }).deleteTimeoutMs).toBe(280000)
  })
})
