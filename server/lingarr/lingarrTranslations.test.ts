// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeLingarrApi, lingarrRequest, type FakeLingarrOptions } from '../test/FakeLingarrApi.js'
import { FetchLingarrGateway, LingarrGatewayError } from './lingarrGateway.js'
import { MAX_REQUEST_PAGES, REQUEST_PAGE_SIZE, TranslationNotFoundError, TranslationStateError } from './translationRequests.js'

let lingarr: FakeLingarrApi | undefined

afterEach(async () => {
  await lingarr?.close()
  lingarr = undefined
})

async function gatewayFor(options: FakeLingarrOptions): Promise<FetchLingarrGateway> {
  lingarr = await FakeLingarrApi.start(options)
  return new FetchLingarrGateway({ url: lingarr.url }, 2000)
}

const posts = () => lingarr!.requests.filter(({ method }) => method === 'POST')

describe('FetchLingarrGateway translation requests', () => {
  it('reads a request with its optional fields absent', async () => {
    const gateway = await gatewayFor({ translationRequests: [lingarrRequest({ id: 5, mediaId: undefined, status: 'Pending' })] })
    expect(await gateway.listTranslations()).toEqual([{
      id: 5, episodeId: null, title: 'Primal - S01E07 - Plague of Madness', targetLanguage: 'pt-BR', status: 'queued',
      createdAt: '2026-12-29T10:00:00+00:00', updatedAt: '2026-12-29T10:02:00+00:00', completedAt: null, errorMessage: null,
    }])
  })

  it('maps every lingarr status', async () => {
    const statuses = ['Pending', 'InProgress', 'Completed', 'Failed', 'Interrupted', 'Cancelled']
    const gateway = await gatewayFor({ translationRequests: statuses.map((status, index) => lingarrRequest({ id: 10 - index, status })) })
    expect((await gateway.listTranslations()).map(({ status }) => status)).toEqual(['queued', 'translating', 'completed', 'failed', 'failed', 'cancelled'])
  })

  it('refuses a status it does not know', async () => {
    const gateway = await gatewayFor({ translationRequests: [lingarrRequest({ status: 'Paused' })] })
    await expect(gateway.listTranslations()).rejects.toThrow('status de tradução desconhecido: "Paused"')
  })

  it('a movie has no episode id, even with a media id', async () => {
    const gateway = await gatewayFor({ translationRequests: [lingarrRequest({ mediaType: 'Movie' })] })
    expect((await gateway.listTranslations())[0].episodeId).toBeNull()
  })

  it('walks the pages newest first and stops at the limit', async () => {
    const many = Array.from({ length: REQUEST_PAGE_SIZE * MAX_REQUEST_PAGES + 1 }, (_, index) => lingarrRequest({ id: index + 1 }))
    const gateway = await gatewayFor({ translationRequests: many })
    const read = await gateway.listTranslations()
    expect(read).toHaveLength(REQUEST_PAGE_SIZE * MAX_REQUEST_PAGES)
    expect(read[0].id).toBe(many.length)
    expect(lingarr!.requests).toHaveLength(MAX_REQUEST_PAGES)
  })

  it('maps every episode to the sonarr id of its show', async () => {
    const shows = [
      { id: 7, sonarrId: 1, title: 'Primal', includeInTranslation: true, seasons: [{ episodes: [{ id: 70 }, { id: 71 }] }, { episodes: [{ id: 72 }] }] },
      { id: 8, sonarrId: 2, title: 'Andor', includeInTranslation: false },
    ]
    const gateway = await gatewayFor({ shows })
    expect([...(await gateway.listEpisodeSeries())]).toEqual([[70, 1], [71, 1], [72, 1]])
  })

  it('counts the lines translated so far', async () => {
    const lines = [1, 2, 3].map((position) => ({ position, source: 'Hi', target: 'Oi' }))
    const gateway = await gatewayFor({ translationRequests: [lingarrRequest({ id: 3, status: 'InProgress', lines }), lingarrRequest({ id: 4, status: 'InProgress' })] })
    expect(await gateway.countTranslatedLines(3)).toBe(3)
    expect(await gateway.countTranslatedLines(4)).toBe(0)
    await expect(gateway.countTranslatedLines(99)).rejects.toThrow(TranslationNotFoundError)
  })

  it('retries a failed request', async () => {
    const gateway = await gatewayFor({ translationRequests: [lingarrRequest({ id: 3, status: 'Failed', stackTrace: 'at X' })] })
    await gateway.retryTranslation(3)
    expect(posts()).toHaveLength(1)
    expect(posts()[0].path).toBe('/api/translationrequest/retry')
    expect(posts()[0].body).toEqual({ id: 3, title: 'Primal - S01E07 - Plague of Madness', sourceLanguage: 'en', targetLanguage: 'pt-BR', mediaType: 'Episode', status: 'Failed' })
    expect((await gateway.listTranslations()).map(({ id, status }) => [id, status])).toEqual([[4, 'queued'], [3, 'failed']])
  })

  it('cancels a queued or running request', async () => {
    const gateway = await gatewayFor({ translationRequests: [lingarrRequest({ id: 3, status: 'Pending' }), lingarrRequest({ id: 4, status: 'InProgress' })] })
    await gateway.cancelTranslation(3)
    await gateway.cancelTranslation(4)
    expect(posts().map(({ path }) => path)).toEqual(['/api/translationrequest/cancel', '/api/translationrequest/cancel'])
    expect((await gateway.listTranslations()).map(({ status }) => status)).toEqual(['cancelled', 'cancelled'])
  })

  it('never sends an action the request state does not allow', async () => {
    const gateway = await gatewayFor({ translationRequests: [lingarrRequest({ id: 3, status: 'Completed' })] })
    await expect(gateway.cancelTranslation(3)).rejects.toThrow(TranslationStateError)
    await expect(gateway.retryTranslation(3)).rejects.toThrow(TranslationStateError)
    await expect(gateway.retryTranslation(99)).rejects.toThrow(TranslationNotFoundError)
    expect(posts()).toEqual([])
  })

  it('a lingarr failure keeps the gateway error', async () => {
    const gateway = await gatewayFor({ failStatus: 500 })
    await expect(gateway.listTranslations()).rejects.toThrow(LingarrGatewayError)
    await expect(gateway.cancelTranslation(1)).rejects.toThrow('HTTP 500 em /api/translationrequest/1')
  })
})
