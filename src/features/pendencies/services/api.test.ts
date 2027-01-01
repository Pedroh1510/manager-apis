import { afterEach, describe, expect, it, vi } from 'vitest'
import { serverHttp } from '../../../lib/http'
import { fetchPendencies, setPendencyIgnored } from './api'

afterEach(() => vi.restoreAllMocks())

describe('pendencies api', () => {
  it('reads the report and ignores by key', async () => {
    const get = vi.spyOn(serverHttp, 'get').mockResolvedValue({ data: 'report' })
    const put = vi.spyOn(serverHttp, 'put').mockResolvedValue({ data: null })
    expect(await fetchPendencies()).toBe('report')
    await setPendencyIgnored('k', true)
    expect(get).toHaveBeenCalledWith('/pendencies')
    expect(put).toHaveBeenCalledWith('/pendencies/ignored', { key: 'k', ignored: true })
  })
})
