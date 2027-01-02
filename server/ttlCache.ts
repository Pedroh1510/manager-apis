interface CacheEntry<T> {
  value: T
  expiresAt: number
}

export const MAX_ENTRIES = 200

/**
 * In-memory answers with an expiry: failures are not kept, equal concurrent requests share one load,
 * and past `maxEntries` the least recently used entry goes.
 * @example const list = await cache.get('one piece', () => load('one piece'), () => 60_000)
 */
export class TtlCache<T> {
  // Map keeps insertion order; a hit re-inserts, so the first key is the least recently used.
  private readonly entries = new Map<string, CacheEntry<T>>()
  private readonly loading = new Map<string, Promise<T>>()

  constructor(
    private readonly now: () => number = Date.now,
    private readonly maxEntries = MAX_ENTRIES,
  ) {}

  /** `ttlMs` is asked once the load ends, which is when the entry starts to age. */
  get(key: string, load: () => Promise<T>, ttlMs: () => number): Promise<T> {
    const hit = this.entries.get(key)
    if (hit && this.now() < hit.expiresAt) {
      this.entries.delete(key)
      this.entries.set(key, hit)
      return Promise.resolve(hit.value)
    }
    return this.loading.get(key) ?? this.startLoad(key, load, ttlMs)
  }

  /** The next `get` of this key loads again; a load still running is shared, since it is as new as another one. */
  forget(key: string): void {
    this.entries.delete(key)
  }

  /** Loads still running answer their callers but are not kept: they may predate whatever made the cache stale. */
  clear(): void {
    this.entries.clear()
    this.loading.clear()
  }

  private startLoad(key: string, load: () => Promise<T>, ttlMs: () => number): Promise<T> {
    const isCurrent = () => this.loading.get(key) === pending
    const pending: Promise<T> = load()
      .then((value) => {
        if (isCurrent()) this.store(key, value, ttlMs())
        return value
      })
      .finally(() => {
        if (isCurrent()) this.loading.delete(key)
      })
    this.loading.set(key, pending)
    return pending
  }

  private store(key: string, value: T, ttlMs: number): void {
    this.entries.delete(key)
    if (this.entries.size >= this.maxEntries) this.entries.delete(this.entries.keys().next().value as string)
    this.entries.set(key, { value, expiresAt: this.now() + ttlMs })
  }
}
