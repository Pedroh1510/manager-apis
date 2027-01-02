// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { DUKE_IMDB, testSite } from '../test/animesFhdFixtures.js'
import { FakeFenixFlix, fenixStream } from '../test/FakeFenixFlix.js'
import { FENIXFLIX } from './dubbedSources.js'
import { FenixFlixAddon } from './fenixFlixCatalog.js'
import { describeRequest } from './siteErrors.js'

const fakes: FakeFenixFlix[] = []
afterEach(async () => void (await Promise.all(fakes.splice(0).map((fake) => fake.close()))))

async function find(body: unknown) {
  const fake = await FakeFenixFlix.start({ answerAddon: (_req, res) => void res.end(typeof body === 'string' ? body : JSON.stringify(body)) })
  fakes.push(fake)
  const { site } = await testSite({}, FENIXFLIX)
  return new FenixFlixAddon(fake.url, site).findDubbedUrl({ imdbId: DUKE_IMDB, seasonNumber: 1, episodeNumber: 1 }, AbortSignal.timeout(5000))
}

describe('FenixFlixAddon', () => {
  it('gives the first dubbed stream and skips the subtitled ones', async () => {
    const streams = [fenixStream('Legendado', 'https://x/sub'), fenixStream('🇧🇷 Dublado', 'https://x/natsu'), fenixStream('🇧🇷 Dublado', 'https://x/lupin')]
    expect(await find({ streams })).toBe('https://x/natsu')
  })

  it('reads the mark in the name, the title or the description', async () => {
    for (const field of ['name', 'title', 'description']) expect(await find({ streams: [{ [field]: '1080p 🇧🇷 Dublado', url: 'https://x/a' }] }), field).toBe('https://x/a')
  })

  it('has none when nothing says Brazilian audio for sure, or there is no link', async () => {
    const streams = [
      fenixStream('Legendado', 'https://x/a'), fenixStream('🇧🇷 Legendado', 'https://x/b'), fenixStream('🇧🇷 Dublado | Legendado', 'https://x/c'), fenixStream('🇪🇸 Dublado', 'https://x/d'),
      { title: '🇧🇷 Dublado', infoHash: 'abc' }, { title: '🇧🇷 Dublado', url: 3 }, { url: 'https://x/e' }, null, 'x',
    ]
    expect(await find({ streams })).toBeNull()
    expect(await find({ streams: [] })).toBeNull()
  })

  it('another shape is a failure of the site, not an absence', async () => {
    for (const [body, message] of [['<html>', 'resposta do FenixFlix não é JSON'], [{}, 'em formato inesperado'], [{ streams: 'x' }, 'em formato inesperado']] as const) {
      const error = await find(body).catch((failure: unknown) => failure)
      expect((error as Error).message).toContain(message)
      expect(describeRequest(error)).toMatchObject({ source: 'fenixflix', step: 'link' })
    }
  })
})
