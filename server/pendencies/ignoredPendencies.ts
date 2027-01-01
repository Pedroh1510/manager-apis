import { join } from 'node:path'
import type { JsonLogger } from '../logger.js'
import { readJsonList } from '../readJsonList.js'
import { writeJsonFile } from '../writeJsonFile.js'

/** The keys of the pendencies the user took off the list; the in-memory one in server/test implements it too. */
export interface IgnoredPendencies {
  /** Never rejects: when the record cannot be read nothing is ignored, and every pendency shows. */
  read(): Promise<string[]>
  setIgnored(key: string, isIgnored: boolean): Promise<void>
}

const FILE_NAME = 'pendencias-ignoradas.json'

/**
 * One JSON file in DATA_DIR, so a deploy does not bring ignored pendencies back.
 * @example await new FileIgnoredPendencies('/app/data', logger).setIgnored(key, true)
 */
export class FileIgnoredPendencies implements IgnoredPendencies {
  private readonly path: string
  /** Changes read and write the whole file, so they run one at a time. */
  private lastChange: Promise<void> = Promise.resolve()

  constructor(
    dataDir: string,
    private readonly logger: JsonLogger,
  ) {
    this.path = join(dataDir, FILE_NAME)
  }

  async read(): Promise<string[]> {
    try {
      return await readJsonList<string>({ path: this.path, key: 'keys', unreadable: 'Pendências ignoradas ilegíveis' })
    } catch (error: unknown) {
      this.logger.error('ignored pendencies unreadable', { reason: error instanceof Error ? error.message : String(error) })
      return []
    }
  }

  setIgnored(key: string, isIgnored: boolean): Promise<void> {
    const change = this.lastChange.then(async () => {
      const others = (await this.read()).filter((other) => other !== key)
      await writeJsonFile(this.path, { keys: isIgnored ? [...others, key] : others })
    })
    // The caller gets the failure; the next change must still run.
    this.lastChange = change.catch(() => {})
    return change
  }
}
