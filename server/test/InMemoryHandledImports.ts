import type { HandledImport, HandledImports } from '../nothingToTranslate/handledImports.js'

/**
 * The record of handled files without a disk.
 * @example new InMemoryHandledImports([handled])
 */
export class InMemoryHandledImports implements HandledImports {
  saveError: Error | null = null
  readError: Error | null = null

  constructor(public entries: HandledImport[] = []) {}

  async read(): Promise<HandledImport[]> {
    if (this.readError) throw this.readError
    return this.entries
  }

  async save(entries: HandledImport[]): Promise<void> {
    if (this.saveError) throw this.saveError
    this.entries = entries
  }
}
