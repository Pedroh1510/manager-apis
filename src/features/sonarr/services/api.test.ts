import { afterEach, describe, expect, it, vi } from 'vitest'
import { serverHttp } from '../../../lib/http'
import { fetchSeriesTranslation, setSeriesTranslation } from './api'

afterEach(() => vi.restoreAllMocks())

describe('series translation requests', () => {
  it('reads the state from the lingarr route', async () => {
    const get = vi.spyOn(serverHttp, 'get').mockResolvedValue({ data: { state: 'off' } })
    expect(await fetchSeriesTranslation(7)).toEqual({ state: 'off' })
    expect(get).toHaveBeenCalledWith('/lingarr/series/7')
  })

  it('sends enabled and resolves to the saved state', async () => {
    const put = vi.spyOn(serverHttp, 'put').mockResolvedValue({ data: { state: 'on' } })
    expect(await setSeriesTranslation(7, true)).toEqual({ state: 'on' })
    expect(put).toHaveBeenCalledWith('/lingarr/series/7', { enabled: true })
  })
})
