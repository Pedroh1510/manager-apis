// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { testSite } from '../test/animesFhdFixtures.js'
import { DUKE_ENTRY, DUKE_SUBTITLED_ENTRY, dukeVideoId, FakeAnimesFhd, type FakeAnimesFhdOptions } from '../test/FakeAnimesFhd.js'
import { MAX_ANSWER_BYTES } from './addonJson.js'
import { AddonCatalog } from './animesFhdCatalog.js'
import { AnimesFhdEntryNotFoundError, SiteRefusedError, describeRequest } from './siteErrors.js'

const sites: FakeAnimesFhd[] = []
afterEach(async () => void (await Promise.all(sites.splice(0).map((site) => site.close()))))

async function catalogOf(options: FakeAnimesFhdOptions = {}) {
  const site = await FakeAnimesFhd.start(options)
  sites.push(site)
  const clock = { now: Date.now() }
  return { site, clock, catalog: new AddonCatalog(site.addonUrl, (await testSite()).site, () => clock.now) }
}
const json = (body: unknown): FakeAnimesFhdOptions => ({ answerAddon: (_req, res) => void res.end(typeof body === 'string' ? body : JSON.stringify(body)) })
const signal = () => AbortSignal.timeout(5000)

describe('AddonCatalog', () => {
  it('searches, with the dubbed entries first', async () => {
    const { site, catalog } = await catalogOf()
    expect(await catalog.search('duke of death/?')).toEqual([
      { id: DUKE_ENTRY, name: 'Shinigami Bocchan to Kuro Maid (Dublado)', year: '2021', isDubbed: true },
      { id: DUKE_SUBTITLED_ENTRY, name: 'Shinigami Bocchan to Kuro Maid', year: '2021', isDubbed: false },
    ])
    expect(site.requests[0].path).toBe('/stremio/catalog/series/afhd-populares/search=duke of death/?.json')
  })

  it('reads an entry', async () => {
    const { site, catalog } = await catalogOf()
    const entry = await catalog.readEntry(DUKE_ENTRY)
    expect(entry).toMatchObject({ id: DUKE_ENTRY, name: 'Shinigami Bocchan to Kuro Maid (Dublado)', isDubbed: true })
    expect(entry.videos).toHaveLength(36)
    expect(entry.videos[12]).toEqual({ id: dukeVideoId(13), title: 'Episódio 13', season: 1, episode: 13 })
    expect(site.requests).toHaveLength(1)
  })

  it('keeps a search and an entry for 6 hours', async () => {
    const { site, clock, catalog } = await catalogOf()
    const lookTwice = async () => {
      for (const text of ['duke', ' DUKE ']) await catalog.search(text)
      for (let count = 0; count < 2; count += 1) await catalog.readEntry(DUKE_ENTRY)
    }
    await lookTwice()
    clock.now += 6 * 3_600_000 - 1
    await lookTwice()
    expect(site.requests).toHaveLength(2)
    clock.now += 1
    await lookTwice()
    expect(site.requests).toHaveLength(4)
  })

  it('a refresh asks the site once, and its answer is kept', async () => {
    const { site, catalog } = await catalogOf()
    for (const refresh of [false, true, false]) {
      await catalog.search('duke', { refresh })
      await catalog.readEntry(DUKE_ENTRY, { refresh })
    }
    expect(site.requests).toHaveLength(4)
  })

  it('never keeps the link of a video', async () => {
    const { site, catalog } = await catalogOf()
    for (let count = 0; count < 2; count += 1) await catalog.readVideoUrl(dukeVideoId(13), signal())
    expect(site.requests).toHaveLength(2)
  })

  it('says which step failed', async () => {
    const steps: [string, (catalog: AddonCatalog) => Promise<unknown>][] = [
      ['catalogo', (catalog) => catalog.search('x')], ['episodios', (catalog) => catalog.readEntry(DUKE_ENTRY)], ['link', (catalog) => catalog.readVideoUrl('afhd:1:2', signal())],
    ]
    for (const [step, run] of steps) {
      const { catalog } = await catalogOf({ answerAddon: (_req, res) => void res.writeHead(500).end() })
      expect(describeRequest(await run(catalog).catch((error: unknown) => error))).toMatchObject({ step, status: 500 })
    }
  })

  it('an unknown entry is not found', async () => {
    const { catalog } = await catalogOf()
    await expect(catalog.readEntry('afhd:1')).rejects.toBeInstanceOf(AnimesFhdEntryNotFoundError)
    const empty = await catalogOf(json({ meta: null }))
    await expect(empty.catalog.readEntry('afhd:1')).rejects.toBeInstanceOf(AnimesFhdEntryNotFoundError)
  })

  it('leaves out videos with an id or number that is not valid', async () => {
    const good = { id: 'afhd:1:2', title: 'a', season: 1, episode: 1 }
    const videos = [good, { ...good, id: 'afhd:1:2/../../x' }, { ...good, id: 'afhd:9:2' }, { ...good, episode: 1.5 }, { ...good, season: '1' }, null]
    const { catalog } = await catalogOf(json({ meta: { id: 'afhd:1', name: 'X', videos } }))
    expect((await catalog.readEntry('afhd:1')).videos).toEqual([good])
  })

  it('gives the link of the first dubbed player', async () => {
    const { site, catalog } = await catalogOf()
    expect(await catalog.readVideoUrl(dukeVideoId(13), signal())).toBe(`${site.url}/link/${dukeVideoId(13)}?_v=signed-value`)
  })

  it('never takes a subtitled player for a dubbed one', async () => {
    const { catalog } = await catalogOf({ streams: { streams: [{ title: 'Player 1 • Legendado', url: 'https://x/a' }] } })
    await expect(catalog.readVideoUrl('afhd:1:2', signal())).rejects.toThrow('não tem player dublado')
  })

  it('a broken, huge or unexpected answer is an error', async () => {
    for (const [body, message] of [['<html>', 'não é JSON'], ['"'.padEnd(MAX_ANSWER_BYTES + 2, 'x'), 'maior que o limite'], [{}, 'formato inesperado']] as const) {
      await expect((await catalogOf(json(body))).catalog.search('x'), message).rejects.toThrow(message)
    }
  })

  it('a refusal by the addon itself is a refusal', async () => {
    const { catalog } = await catalogOf({ answerAddon: (_req, res) => void res.writeHead(403).end() })
    await expect(catalog.readVideoUrl('afhd:1:2', signal())).rejects.toBeInstanceOf(SiteRefusedError)
  })
})
