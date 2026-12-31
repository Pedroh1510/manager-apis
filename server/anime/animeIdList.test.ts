// @vitest-environment node
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { ANIME_LIST_FIXTURE } from '../test/animeListFixture.js'
import { FakeAnimeListApi } from '../test/FakeAnimeListApi.js'
import { DailyAnimeIdList, toAnimeIdMap } from './animeIdList.js'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const FRIEREN_ID = 182255
const NEW_ID = 777
const WITH_NEW_ANIME = JSON.stringify([...ANIME_LIST_FIXTURE, { anilist_id: NEW_ID, tvdb_id: 888, season: { tvdb: 1 } }])

let api: FakeAnimeListApi
let dir: string
let now: number
let logLines: string[]

beforeEach(async () => {
  api = await FakeAnimeListApi.start()
  dir = join(mkdtempSync(join(tmpdir(), 'manager-apis-ids-')), 'data')
  now = Date.UTC(2026, 11, 31)
  logLines = []
})

afterEach(() => api.close())

/** A new instance over the same folder is what a restart looks like. */
const startList = (dataDir = dir) =>
  new DailyAnimeIdList({ url: api.url, dataDir }, createJsonLogger((line) => logLines.push(line)), { now: () => now })

describe('toAnimeIdMap', () => {
  it('keeps the tvdb id and season of the entries that have both ids, season 1 when absent', () => {
    expect([...toAnimeIdMap(ANIME_LIST_FIXTURE)]).toEqual([
      [FRIEREN_ID, { tvdbId: 424536, seasonNumber: 2 }],
      [397, { tvdbId: 72025, seasonNumber: 3 }],
      [290, { tvdbId: 72025, seasonNumber: 1 }],
      [1124, { tvdbId: 72025, seasonNumber: 0 }],
    ])
  })

  it('rejects anything that is not a list with ids', () => {
    expect(() => toAnimeIdMap({ message: 'moved' })).toThrow('esperado array, recebido object')
    expect(() => toAnimeIdMap([{ mal_id: 1 }])).toThrow('nenhuma das 1 entradas tem anilist_id e tvdb_id')
  })
})

describe('DailyAnimeIdList', () => {
  it('downloads once for many reads, concurrent ones included', async () => {
    const list = startList()
    const [first] = await Promise.all([list.read(), list.read()])
    now += DAY_MS - 1
    await list.read()

    expect(first.get(FRIEREN_ID)).toEqual({ tvdbId: 424536, seasonNumber: 2 })
    expect(api.downloads).toBe(1)
  })

  it('after a day answers the old copy at once and refreshes behind it', async () => {
    const list = startList()
    await list.read()
    api.body = WITH_NEW_ANIME
    now += DAY_MS

    expect((await list.read()).has(NEW_ID)).toBe(false)
    await vi.waitFor(async () => expect((await list.read()).has(NEW_ID)).toBe(true))
    expect(api.downloads).toBe(2)
  })

  it('a restart uses the disk copy without downloading, until it is a day old', async () => {
    await startList().read()
    const restarted = startList()
    expect((await restarted.read()).size).toBe(4)
    expect(api.downloads).toBe(1)

    now += DAY_MS
    await restarted.read()
    await vi.waitFor(() => expect(api.downloads).toBe(2))
  })

  it('a failed download keeps the disk copy, however old', async () => {
    await startList().read()
    api.status = 503
    now += 30 * DAY_MS
    const restarted = startList()

    expect((await restarted.read()).size).toBe(4)
    await vi.waitFor(() => expect(logLines.join('\n')).toContain('HTTP 503'))
    expect((await restarted.read()).size).toBe(4)
  })

  it('a broken download does not replace the good copy', async () => {
    await startList().read()
    api.body = '<html>rate limited</html>'
    now += DAY_MS
    await startList().read()
    await vi.waitFor(() => expect(logLines.join('\n')).toContain('anime id list download failed'))

    expect((await startList().read()).size).toBe(4)
  })

  it('never downloaded answers an empty map and waits an hour before trying again', async () => {
    api.status = 500
    const list = startList()
    expect((await list.read()).size).toBe(0)
    now += HOUR_MS - 1
    await list.read()
    expect(api.downloads).toBe(1)

    api.status = 200
    now += 1
    expect((await list.read()).size).toBe(4)
    expect(api.downloads).toBe(2)
  })

  it('a corrupt disk copy is logged and downloaded again', async () => {
    await startList().read()
    const [file] = readdirSync(dir)
    writeFileSync(join(dir, file), '{"downloadedAt":')

    expect((await startList().read()).size).toBe(4)
    expect(api.downloads).toBe(2)
    expect(logLines.join('\n')).toContain('anime id list disk copy unreadable')
  })

  it('a folder it cannot write to is logged and the list still works from memory', async () => {
    const notAFolder = join(mkdtempSync(join(tmpdir(), 'manager-apis-ids-')), 'file')
    writeFileSync(notAFolder, '')
    const list = startList(notAFolder)

    expect((await list.read()).size).toBe(4)
    expect(logLines.join('\n')).toContain('anime id list not saved')
  })
})
