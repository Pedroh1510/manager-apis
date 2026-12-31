import { join } from 'node:path'
import { readJsonList } from '../readJsonList.js'
import { writeJsonFile } from '../writeJsonFile.js'

/** `half_done`: the replacement started and has not finished; the next rounds go on from there. */
export type HandledAction = 'replaced' | 'kept' | 'half_done'

/** What was done about one imported file without an English subtitle. */
export interface HandledImport {
  /** Sonarr episode file id; an episode downloaded again gets another one. */
  fileId: number
  seriesId: number
  episodeIds: number[]
  /** `Series - S01E03` */
  title: string
  release: string
  action: HandledAction
  /** pt-BR, shown on the Traduções screen. */
  reason: string
  /** ISO date */
  checkedAt: string
  attempts: number
  /** false: worth another look in the next round. */
  isFinal: boolean
  /** The history record to mark as failed; null while nothing is to be replaced. */
  grabId: number | null
}

/** The record of what was handled; the in-memory one in server/test implements it too. */
export interface HandledImports {
  /** Newest first. Rejects when the record exists but cannot be read: guessing "empty" would repeat actions. */
  read(): Promise<HandledImport[]>
  save(entries: HandledImport[]): Promise<void>
}

const FILE_NAME = 'nothing-to-translate.json'

/**
 * One JSON file in DATA_DIR, so a deploy does not handle the same files again.
 * @example await new FileHandledImports('/app/data').read()
 */
export class FileHandledImports implements HandledImports {
  private readonly path: string

  constructor(dataDir: string) {
    this.path = join(dataDir, FILE_NAME)
  }

  read(): Promise<HandledImport[]> {
    return readJsonList<HandledImport>({ path: this.path, key: 'entries', unreadable: 'registro de "Sem legenda para traduzir" ilegível' })
  }

  save(entries: HandledImport[]): Promise<void> {
    return writeJsonFile(this.path, { entries })
  }
}
