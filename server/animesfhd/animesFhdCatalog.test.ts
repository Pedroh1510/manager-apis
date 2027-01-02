// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { DUKE_ENTRY, DUKE_SUBTITLED_ENTRY, dukeVideoId, FakeAnimesFhd, LOCAL_POLICY, type FakeAnimesFhdOptions } from '../test/FakeAnimesFhd.js'
import { AddonCatalog, MAX_ANSWER_BYTES } from './animesFhdCatalog.js'
import { AnimesFhdEntryNotFoundError, AnimesFhdRefusedError } from './animesFhdErrors.js'

const sites: FakeAnimesFhd[] = []
afterEach(async () => void (await Promise.all(sites.splice(0).map((site) => site.close()))))

async function catalogOf(options: FakeAnimesFhdOptions = {}) {
  const site = await FakeAnimesFhd.start(options)
  sites.push(site)
  return { site, catalog: new AddonCatalog(site.addonUrl, LOCAL_POLICY) }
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

  it('reads an entry once for repeated looks', async () => {
    const { site, catalog } = await catalogOf()
    const entry = await catalog.readEntry(DUKE_ENTRY)
    await catalog.readEntry(DUKE_ENTRY)
    expect(entry).toMatchObject({ id: DUKE_ENTRY, name: 'Shinigami Bocchan to Kuro Maid (Dublado)', isDubbed: true })
    expect(entry.videos).toHaveLength(36)
    expect(entry.videos[12]).toEqual({ id: dukeVideoId(13), title: 'Episódio 13', season: 1, episode: 13 })
    expect(site.requests).toHaveLength(1)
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
    await expect(catalog.readVideoUrl('afhd:1:2', signal())).rejects.toBeInstanceOf(AnimesFhdRefusedError)
  })
})
