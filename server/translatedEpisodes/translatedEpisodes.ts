import { join } from 'node:path'
import { readJsonList } from '../readJsonList.js'
import { writeJsonFile } from '../writeJsonFile.js'

/** `extract`: Lingarr takes the English subtitle out of the video first. `file`: the one beside the video was sent. */
export type TranslationRequestKind = 'extract' | 'file'

/** "Episódio com tradução": one episode downloaded with Legenda EN, in a series that Lingarr does not translate. */
export interface TranslatedEpisode {
  seriesId: number
  /** Sonarr's episode id */
  episodeId: number
  /** `Series - S01E03` */
  title: string
  /** The file the episode had when the release was chosen; it is not the one to translate. */
  replacedFileId: number | null
  /** ISO date; with the episode it identifies the choice, since another release may be chosen later. */
  markedAt: string
  /** The last thing asked of Lingarr; null before the first. */
  request: {
    fileId: number
    kind: TranslationRequestKind
    /** ISO date */
    at: string
    /** Lingarr's newest request for the episode at that moment, 0 without any: a greater one came after. */
    lastRequestId: number
  } | null
  /** Set while the downloaded file has no English subtitle to translate: a "Sem legenda para traduzir" pendency. */
  withoutEnglish: { fileId: number; reason: string; since: string } | null
}

/** The list of "Episódios com tradução"; the in-memory one in server/test implements it too. */
export interface TranslatedEpisodes {
  /** Rejects when the record exists but cannot be read. */
  list(): Promise<TranslatedEpisode[]>
  /** Takes the place of an earlier choice for the same episode. */
  add(entry: TranslatedEpisode): Promise<void>
  /** Ignored when another release was chosen meanwhile. */
  update(entry: TranslatedEpisode): Promise<void>
  /** Ignored when another release was chosen meanwhile. */
  remove(entry: TranslatedEpisode): Promise<void>
}

const FILE_NAME = 'episodios-com-traducao.json'

const isSameMark = (a: TranslatedEpisode, b: TranslatedEpisode) => a.episodeId === b.episodeId && a.markedAt === b.markedAt

/**
 * One JSON file in DATA_DIR, so a deploy does not forget an episode.
 * @example await new FileTranslatedEpisodes('/app/data').list()
 */
export class FileTranslatedEpisodes implements TranslatedEpisodes {
  private readonly path: string
  /** The grab route and the round share the file, so changes run one at a time. */
  private lastChange: Promise<void> = Promise.resolve()

  constructor(dataDir: string) {
    this.path = join(dataDir, FILE_NAME)
  }

  list(): Promise<TranslatedEpisode[]> {
    return readJsonList<TranslatedEpisode>({ path: this.path, key: 'episodes', unreadable: 'Episódios com tradução ilegíveis' })
  }

  add(entry: TranslatedEpisode): Promise<void> {
    return this.change((entries) => [...entries.filter(({ episodeId }) => episodeId !== entry.episodeId), entry])
  }

  update(entry: TranslatedEpisode): Promise<void> {
    return this.change((entries) => entries.map((item) => (isSameMark(item, entry) ? entry : item)))
  }

  remove(entry: TranslatedEpisode): Promise<void> {
    return this.change((entries) => entries.filter((item) => !isSameMark(item, entry)))
  }

  private change(edit: (entries: TranslatedEpisode[]) => TranslatedEpisode[]): Promise<void> {
    const change = this.lastChange.then(async () => writeJsonFile(this.path, { episodes: edit(await this.list()) }))
    // The caller gets the failure; the next change must still run.
    this.lastChange = change.catch(() => {})
    return change
  }
}
