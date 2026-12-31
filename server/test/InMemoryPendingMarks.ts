import type { PendingMarks } from '../languageMode/pendingMarks.js'

/**
 * Pending marks without a disk; `error` makes every call fail.
 * @example new InMemoryPendingMarks([7])
 */
export class InMemoryPendingMarks implements PendingMarks {
  error: Error | null = null

  constructor(public seriesIds: number[] = []) {}

  async list(): Promise<number[]> {
    if (this.error) throw this.error
    return this.seriesIds
  }

  async add(seriesId: number): Promise<void> {
    this.seriesIds = [...(await this.list()).filter((id) => id !== seriesId), seriesId]
  }

  async remove(seriesId: number): Promise<void> {
    this.seriesIds = (await this.list()).filter((id) => id !== seriesId)
  }
}
