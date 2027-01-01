import type { IgnoredPendencies } from '../pendencies/ignoredPendencies.js'

/** What was ignored, without a disk. */
export class InMemoryIgnoredPendencies implements IgnoredPendencies {
  constructor(private keys: string[] = []) {}

  async read(): Promise<string[]> {
    return this.keys
  }

  async setIgnored(key: string, isIgnored: boolean): Promise<void> {
    const others = this.keys.filter((other) => other !== key)
    this.keys = isIgnored ? [...others, key] : others
  }
}
