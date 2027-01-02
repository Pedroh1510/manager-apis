import type { TranslatedEpisode, TranslatedEpisodes } from '../translatedEpisodes/translatedEpisodes.js'

/**
 * The list of "Episódios com tradução" without a disk; `readError` and `writeError` make the calls fail.
 * @example new InMemoryTranslatedEpisodes([marked])
 */
export class InMemoryTranslatedEpisodes implements TranslatedEpisodes {
  readError: Error | null = null
  writeError: Error | null = null

  constructor(public entries: TranslatedEpisode[] = []) {}

  async list(): Promise<TranslatedEpisode[]> {
    if (this.readError) throw this.readError
    return this.entries
  }

  async add(entry: TranslatedEpisode): Promise<void> {
    if (this.writeError) throw this.writeError
    this.entries = [...this.entries.filter(({ episodeId }) => episodeId !== entry.episodeId), entry]
  }

  async update(entry: TranslatedEpisode): Promise<void> {
    if (this.writeError) throw this.writeError
    this.entries = this.entries.map((item) => (isSameMark(item, entry) ? entry : item))
  }

  async remove(entry: TranslatedEpisode): Promise<void> {
    if (this.writeError) throw this.writeError
    this.entries = this.entries.filter((item) => !isSameMark(item, entry))
  }
}

const isSameMark = (a: TranslatedEpisode, b: TranslatedEpisode) => a.episodeId === b.episodeId && a.markedAt === b.markedAt
