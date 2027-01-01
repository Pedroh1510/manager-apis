// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeMangasApi, type FakeMangasData } from '../test/FakeMangasApi.js'
import { closedPort } from '../test/ports.js'
import { BLOCKED_MAX_AGE_MS, FetchBlockedChaptersGateway, MAX_PARALLEL_READS, MangasGatewayError, type RawBlockedChapter } from './blockedChaptersGateway.js'

const block = (idBlockedChapter: number): RawBlockedChapter => ({
  idBlockedChapter, idMangaConnector: 3, idPlugin: 'tcb', idChapterPlugin: `c-${idBlockedChapter}`, volume: '177.0000', reason: null, createdAt: '2026-12-31T12:00:00.000Z',
})

let mangas: FakeMangasApi | undefined

afterEach(async () => {
  await mangas?.close()
  mangas = undefined
})

async function gatewayFor(data: FakeMangasData, now?: () => number): Promise<FetchBlockedChaptersGateway> {
  mangas = await FakeMangasApi.start(data)
  return new FetchBlockedChaptersGateway({ url: `${mangas.url}/` }, now)
}

describe('FetchBlockedChaptersGateway', () => {
  it('lists the blocked chapters of every manga with its title', async () => {
    const gateway = await gatewayFor({ mangas: [{ idManga: 1, title: 'Bleach' }, { idManga: 2, title: 'Frieren' }], blocked: { 1: [block(10)], 2: [block(20)] } })
    expect(await gateway.listBlocked()).toEqual([{ ...block(10), idManga: 1, mangaTitle: 'Bleach' }, { ...block(20), idManga: 2, mangaTitle: 'Frieren' }])
  })

  it('one manga that fails fails the whole list, and the failure is not kept', async () => {
    const data: FakeMangasData = { mangas: [{ idManga: 1, title: 'Bleach' }, { idManga: 2, title: 'Frieren' }], blocked: { 1: [block(10)] } }
    const gateway = await gatewayFor(data)
    await expect(gateway.listBlocked()).rejects.toThrow('HTTP 404 em /mangas/adm/2/blocked-chapters')
    data.blocked![2] = []
    expect(await gateway.listBlocked()).toHaveLength(1)
  })

  it('keeps the answer for some minutes', async () => {
    let now = 0
    const gateway = await gatewayFor({ mangas: [{ idManga: 1, title: 'Bleach' }], blocked: { 1: [block(10)] } }, () => now)
    await gateway.listBlocked()
    now = BLOCKED_MAX_AGE_MS - 1
    await gateway.listBlocked()
    expect(mangas!.urls).toHaveLength(2)
    now = BLOCKED_MAX_AGE_MS
    await gateway.listBlocked()
    expect(mangas!.urls).toHaveLength(4)
  })

  it('reads a few mangas at a time', async () => {
    const list = Array.from({ length: 23 }, (_, index) => ({ idManga: index + 1, title: `M${index}` }))
    const gateway = await gatewayFor({ mangas: list, blocked: Object.fromEntries(list.map(({ idManga }) => [idManga, [block(idManga)]])) })
    expect((await gateway.listBlocked()).map(({ idManga }) => idManga)).toEqual(list.map(({ idManga }) => idManga))
    expect(mangas!.maxOpen).toBeLessThanOrEqual(MAX_PARALLEL_READS)
  })

  it('failures become gateway errors that say where', async () => {
    await expect((await gatewayFor({ failStatus: 500 })).listBlocked()).rejects.toThrow(/^manager-mangas indisponível em .*: HTTP 500 em \/mangas\/adm$/)
    await mangas!.close()
    await expect((await gatewayFor({ brokenJson: true })).listBlocked()).rejects.toThrow('resposta não é JSON em /mangas/adm')
    const refused = new FetchBlockedChaptersGateway({ url: `http://127.0.0.1:${await closedPort()}` })
    await expect(refused.listBlocked()).rejects.toThrow(MangasGatewayError)
    await expect(refused.listBlocked()).rejects.toThrow('ECONNREFUSED')
  })
})
