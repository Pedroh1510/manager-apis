// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeLingarrApi, type FakeLingarrOptions, type FakeLingarrShow } from '../test/FakeLingarrApi.js'
import { FetchLingarrGateway, LINGARR_PAGE_SIZE, LingarrGatewayError, LingarrShowNotFoundError } from './lingarrGateway.js'

const show = (id: number, sonarrId: number, title: string, includeInTranslation = false): FakeLingarrShow => ({ id, sonarrId, title, includeInTranslation })
const WIRE = { sonarrId: 1, title: 'The Wire' }

let lingarr: FakeLingarrApi | undefined

afterEach(async () => {
  await lingarr?.close()
  lingarr = undefined
})

async function gatewayFor(options: FakeLingarrOptions, timeoutMs = 2000): Promise<FetchLingarrGateway> {
  lingarr = await FakeLingarrApi.start(options)
  return new FetchLingarrGateway({ url: lingarr.url }, timeoutMs)
}

describe('FetchLingarrGateway', () => {
  it('reads the include flag of the show with that sonarr id', async () => {
    const gateway = await gatewayFor({ shows: [show(1, 90, 'The Wire'), show(7, 1, 'The Wire', true)] })
    expect(await gateway.isTranslated(WIRE)).toBe(true)
    expect(await gateway.isTranslated({ sonarrId: 90, title: 'The Wire' })).toBe(false)
  })

  it('searches by title first, so one small request is enough', async () => {
    const gateway = await gatewayFor({ shows: [show(7, 1, 'The Wire'), show(8, 2, 'Andor')] })
    await gateway.isTranslated(WIRE)
    expect(lingarr!.requests).toHaveLength(1)
    expect(lingarr!.requests[0]).toMatchObject({ method: 'GET', path: '/api/media/shows', query: { searchQuery: 'The Wire', pageNumber: '1' } })
  })

  it('walks every page of the title search', async () => {
    const homonyms = Array.from({ length: LINGARR_PAGE_SIZE }, (_, index) => show(index + 100, index + 100, `The Wire ${index}`))
    const gateway = await gatewayFor({ shows: [...homonyms, show(7, 1, 'The Wire', true)] })
    expect(await gateway.isTranslated(WIRE)).toBe(true)
    expect(lingarr!.requests.map(({ query }) => query.pageNumber)).toEqual(['1', '2'])
  })

  it('falls back to the whole list when the title search misses the show', async () => {
    const gateway = await gatewayFor({ shows: [show(7, 1, 'Élite', true)] })
    expect(await gateway.isTranslated({ sonarrId: 1, title: 'Élite' })).toBe(true)
    expect(lingarr!.requests.map(({ query }) => query.searchQuery)).toEqual(['Élite', undefined])
  })

  it('a show lingarr has not synced yet is a not found error', async () => {
    const gateway = await gatewayFor({ shows: [show(8, 2, 'Andor')] })
    await expect(gateway.isTranslated(WIRE)).rejects.toThrow(LingarrShowNotFoundError)
    await expect(gateway.setTranslated(WIRE, true)).rejects.toThrow('The Wire ainda não foi sincronizada no Lingarr')
    expect(lingarr!.requests.some(({ method }) => method === 'POST')).toBe(false)
  })

  it('asks lingarr to copy the series from sonarr', async () => {
    const gateway = await gatewayFor({})
    await gateway.syncShows()
    expect(lingarr!.requests).toMatchObject([{ method: 'POST', path: '/api/schedule/job/index/shows' }])
    await lingarr!.close()
    await expect((await gatewayFor({ failStatus: 500 })).syncShows()).rejects.toThrow(LingarrGatewayError)
  })

  it('sets the include flag by the lingarr id', async () => {
    const gateway = await gatewayFor({ shows: [show(7, 1, 'The Wire')] })
    await gateway.setTranslated(WIRE, true)
    expect(lingarr!.requests.at(-1)).toMatchObject({ method: 'POST', path: '/api/media/include', body: { mediaType: 'Show', id: 7, include: true } })
    expect(await gateway.isTranslated(WIRE)).toBe(true)
    await gateway.setTranslated(WIRE, false)
    expect(await gateway.isTranslated(WIRE)).toBe(false)
  })

  it('a 200 false from include is a failure', async () => {
    const gateway = await gatewayFor({ shows: [show(7, 1, 'The Wire')], refuseInclude: true })
    await expect(gateway.setTranslated(WIRE, true)).rejects.toThrow('Lingarr não salvou a tradução de The Wire')
  })

  it('explains a lingarr that asks for login or onboarding', async () => {
    for (const failStatus of [401, 403]) {
      const gateway = await gatewayFor({ failStatus })
      await expect(gateway.isTranslated(WIRE)).rejects.toThrow(`Lingarr recusou o acesso (HTTP ${failStatus}): conclua o onboarding e desligue a autenticação (AUTH_ENABLED=false)`)
      await lingarr!.close()
    }
  })

  it('names the url and the reason of any other failure', async () => {
    const cases: [FakeLingarrOptions, string][] = [
      [{ failStatus: 500 }, 'HTTP 500 em /api/media/shows'],
      [{ brokenJson: true }, 'resposta não é JSON em /api/media/shows'],
      [{ delayMs: 300 }, 'timeout'],
    ]
    for (const [options, reason] of cases) {
      const failure = await (await gatewayFor(options, 100)).isTranslated(WIRE).catch((error: unknown) => error)
      expect(failure).toBeInstanceOf(LingarrGatewayError)
      expect((failure as Error).message).toContain(`Lingarr indisponível em ${lingarr!.url}: `)
      expect((failure as Error).message).toContain(reason)
      await lingarr!.close()
    }
  })
})
