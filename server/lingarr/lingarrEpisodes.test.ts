// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeLingarrApi, type FakeLingarrOptions } from '../test/FakeLingarrApi.js'
import { FetchLingarrGateway, LingarrShowNotFoundError } from './lingarrGateway.js'

let lingarr: FakeLingarrApi | undefined

afterEach(async () => {
  await lingarr?.close()
  lingarr = undefined
})

async function gatewayFor(options: FakeLingarrOptions): Promise<FetchLingarrGateway> {
  lingarr = await FakeLingarrApi.start(options)
  return new FetchLingarrGateway({ url: lingarr.url }, 2000)
}

const posts = () => lingarr!.requests.filter(({ method }) => method === 'POST').map(({ path, body }) => ({ path, body }))
const monster = { sonarrId: 217, title: 'Monster Eater' }

describe('FetchLingarrGateway episodes', () => {
  it('maps the sonarr episodes of a series to the lingarr ones', async () => {
    const gateway = await gatewayFor({
      shows: [{ id: 7, ...monster, includeInTranslation: true, seasons: [{ episodes: [{ id: 70, sonarrId: 30 }] }, { episodes: [{ id: 71, sonarrId: 31 }] }] }],
    })
    expect(await gateway.listSeriesEpisodes(monster)).toEqual(new Map([[30, 70], [31, 71]]))
  })

  it('says so when lingarr does not have the series yet', async () => {
    const gateway = await gatewayFor({ shows: [] })
    await expect(gateway.listSeriesEpisodes(monster)).rejects.toThrow(LingarrShowNotFoundError)
  })

  it('reads the file name lingarr has for an episode, null when it does not have the episode or the series', async () => {
    const gateway = await gatewayFor({ shows: [{ id: 7, ...monster, includeInTranslation: false, seasons: [{ episodes: [{ id: 70, sonarrId: 30, fileName: 'S01E01 SDTV' }] }] }] })
    expect(await gateway.readEpisodeFileName(monster, 30)).toBe('S01E01 SDTV')
    expect(await gateway.readEpisodeFileName(monster, 31)).toBeNull()
    expect(await gateway.readEpisodeFileName({ sonarrId: 99, title: 'Outra' }, 30)).toBeNull()
  })

  it('asks for the translation of one subtitle file, with every field lingarr requires', async () => {
    const gateway = await gatewayFor({})
    await gateway.translateFile(70, '/tv/Monster Eater/E01.en.ass')
    expect(posts()).toEqual([{
      path: '/api/translate/file',
      body: { mediaId: 70, mediaType: 'Episode', subtitlePath: '/tv/Monster Eater/E01.en.ass', subtitleFormat: '.ass', sourceLanguage: 'en', targetLanguage: 'pt' },
    }])
  })

  it('asks for one episode to be extracted and translated', async () => {
    const gateway = await gatewayFor({})
    await gateway.extractAndTranslate(monster, 30)
    expect(posts()).toEqual([{ path: '/api/webhook/sonarr', body: { eventType: 'Download', series: { id: 217, title: 'Monster Eater' }, episodes: [{ id: 30 }] } }])
  })

  it('reports lingarr being down', async () => {
    const gateway = await gatewayFor({ failStatus: 500 })
    await expect(gateway.extractAndTranslate(monster, 30)).rejects.toThrow('HTTP 500 em /api/webhook/sonarr')
  })
})
