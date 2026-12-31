// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { TtlCache } from './ttlCache.js'

const TTL_MS = 1000

describe('TtlCache', () => {
  it('a load still running when the cache is cleared is not kept', async () => {
    const cache = new TtlCache<string>(() => 0)
    let finishStale: (value: string) => void = () => undefined
    const stale = cache.get('k', () => new Promise((resolve) => { finishStale = resolve }), () => TTL_MS)
    cache.clear()
    finishStale('stale')
    expect(await stale).toBe('stale')
    expect(await cache.get('k', async () => 'fresh', () => TTL_MS)).toBe('fresh')
    expect(await cache.get('k', async () => 'unused', () => TTL_MS)).toBe('fresh')
  })

  it('a failed load is not kept', async () => {
    const cache = new TtlCache<string>(() => 0)
    await expect(cache.get('k', () => Promise.reject(new Error('boom')), () => TTL_MS)).rejects.toThrow('boom')
    expect(await cache.get('k', async () => 'ok', () => TTL_MS)).toBe('ok')
  })
})
