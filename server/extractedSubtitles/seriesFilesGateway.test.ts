// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeSonarrApi, type FakeSonarrOptions } from '../test/FakeSonarrApi.js'
import { FetchSeriesFilesGateway } from './seriesFilesGateway.js'

let sonarr: FakeSonarrApi | undefined

afterEach(async () => {
  await sonarr?.close()
  sonarr = undefined
})

async function gatewayFor(options: FakeSonarrOptions) {
  sonarr = await FakeSonarrApi.start(options)
  return new FetchSeriesFilesGateway({ url: sonarr.url, apiKey: 'k3y-abc' })
}

const series = { id: 217, title: 'Monster Eater', path: '/tv/Monster Eater', sortTitle: 'monster eater', year: 2026, status: 'continuing', seasons: [] }
const episode = { id: 30, seasonNumber: 1, episodeNumber: 5, title: 'T', hasFile: true, monitored: true, episodeFileId: 900 }
const file = { id: 900, size: 5, path: '/tv/Monster Eater/Season 1/S01E05E06.mkv', mediaInfo: { subtitles: 'eng/chi/chi' } }

describe('FetchSeriesFilesGateway', () => {
  it('reads the folder and the tracks of every file of a series', async () => {
    const gateway = await gatewayFor({
      series: [series],
      episodes: [episode, { ...episode, id: 31, episodeNumber: 6 }, { ...episode, id: 32, episodeNumber: 7, episodeFileId: 901 }],
      episodeFiles: [file, { ...file, id: 901, mediaInfo: undefined }],
    })
    expect(await gateway.readSeriesFiles(217)).toEqual({
      id: 217, title: 'Monster Eater', path: '/tv/Monster Eater',
      files: [
        { id: 900, path: file.path, size: 5, subtitles: ['eng', 'chi', 'chi'], episode: 'S01E05E06', episodeIds: [30, 31] },
        { id: 901, path: file.path, size: 5, subtitles: null, episode: 'S01E07', episodeIds: [32] },
      ],
    })
  })

  it('leaves out a file without path or episodes', async () => {
    const gateway = await gatewayFor({ series: [series], episodes: [episode], episodeFiles: [{ ...file, path: undefined }, { ...file, id: 5 }] })
    expect(await gateway.readSeriesFiles(217)).toMatchObject({ files: [] })
  })
})
