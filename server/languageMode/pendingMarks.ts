import { join } from 'node:path'
import type { JsonLogger } from '../logger.js'
import { readJsonList } from '../readJsonList.js'
import { writeJsonFile } from '../writeJsonFile.js'

/**
 * Sonarr ids of the series whose mark failed when they were added, and only those: a series unmarked by hand
 * looks the same in Lingarr, so nothing else may enter. The in-memory one in server/test implements it too.
 */
export interface PendingMarks {
  /** Oldest first. Rejects when the record exists but cannot be read. */
  list(): Promise<number[]>
  add(seriesId: number): Promise<void>
  remove(seriesId: number): Promise<void>
}

/**
 * Forgets a series whose mark is settled; a failure is only logged, since the mark itself is already right.
 * @example await forgetPendingMark(pendingMarks, 217, logger)
 */
export async function forgetPendingMark(pending: PendingMarks | null, seriesId: number, logger: JsonLogger): Promise<void> {
  try {
    await pending?.remove(seriesId)
  } catch (error: unknown) {
    logger.error('pending translation mark not removed', { seriesId, reason: error instanceof Error ? error.message : String(error) })
  }
}

const FILE_NAME = 'pending-translation-marks.json'

/**
 * One JSON file in DATA_DIR, so a deploy does not forget a series.
 * @example await new FilePendingMarks('/app/data').add(217)
 */
export class FilePendingMarks implements PendingMarks {
  private readonly path: string
  /** The add route and the round share the file, so changes run one at a time. */
  private lastChange: Promise<void> = Promise.resolve()

  constructor(dataDir: string) {
    this.path = join(dataDir, FILE_NAME)
  }

  list(): Promise<number[]> {
    return readJsonList<number>({ path: this.path, key: 'seriesIds', unreadable: 'marcações pendentes ilegíveis' })
  }

  add(seriesId: number): Promise<void> {
    return this.change((ids) => (ids.includes(seriesId) ? ids : [...ids, seriesId]))
  }

  remove(seriesId: number): Promise<void> {
    return this.change((ids) => ids.filter((id) => id !== seriesId))
  }

  private change(update: (ids: number[]) => number[]): Promise<void> {
    const change = this.lastChange.then(async () => writeJsonFile(this.path, { seriesIds: update(await this.list()) }))
    // The caller gets the failure; the next change must still run.
    this.lastChange = change.catch(() => {})
    return change
  }
}
