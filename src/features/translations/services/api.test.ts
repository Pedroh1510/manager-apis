import { afterEach, describe, expect, it, vi } from 'vitest'
import { serverHttp } from '../../../lib/http'
import { cancelTranslation, fetchNothingToTranslate, fetchSeriesTranslations, fetchTranslationQueue, fetchTranslatorStatus, retryTranslation } from './api'

afterEach(() => vi.restoreAllMocks())

describe('translations api', () => {
  it('reads and acts on the server routes', async () => {
    const get = vi.spyOn(serverHttp, 'get').mockResolvedValue({ data: 'answer' })
    const post = vi.spyOn(serverHttp, 'post').mockResolvedValue({ data: null })
    expect([await fetchTranslationQueue(), await fetchTranslatorStatus(), await fetchSeriesTranslations(), await fetchNothingToTranslate()]).toEqual(['answer', 'answer', 'answer', 'answer'])
    await retryTranslation(3)
    await cancelTranslation(4)
    expect(get.mock.calls).toEqual([['/translations'], ['/translations/translator'], ['/translations/series'], ['/translations/nothing-to-translate']])
    expect(post.mock.calls).toEqual([['/translations/3/retry'], ['/translations/4/cancel']])
  })
})
