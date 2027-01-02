import { join } from 'node:path'
import { readJsonList } from '../readJsonList.js'
import { writeJsonFile } from '../writeJsonFile.js'

/** "Série no AnimesFHD": the entry a series of the library is tied to. */
export interface SeriesLink {
  seriesId: number
  /** `afhd:<number>` */
  entryId: string
  name: string
}

export interface SeriesLinks {
  /** Rejects when the record exists but cannot be read. */
  find(seriesId: number): Promise<SeriesLink | null>
  /** Takes the place of an earlier link of the same series. */
  save(link: SeriesLink): Promise<void>
  remove(seriesId: number): Promise<void>
}

/** The record cannot be read or written (500). */
export class SeriesLinksFileError extends Error {}

const FILE_NAME = 'series-no-animesfhd.json'

/**
 * One JSON file in DATA_DIR, so a deploy does not forget a link.
 * @example await new FileSeriesLinks('/app/data').find(7)
 */
export class FileSeriesLinks implements SeriesLinks {
  private readonly path: string
  /** Two requests may change the file at once, so changes run one at a time. */
  private lastChange: Promise<void> = Promise.resolve()

  constructor(dataDir: string) {
    this.path = join(dataDir, FILE_NAME)
  }

  async find(seriesId: number): Promise<SeriesLink | null> {
    return (await this.list()).find((link) => link.seriesId === seriesId) ?? null
  }

  save(link: SeriesLink): Promise<void> {
    return this.change((links) => [...links.filter(({ seriesId }) => seriesId !== link.seriesId), link])
  }

  remove(seriesId: number): Promise<void> {
    return this.change((links) => links.filter((link) => link.seriesId !== seriesId))
  }

  private async list(): Promise<SeriesLink[]> {
    try {
      return await readJsonList<SeriesLink>({ path: this.path, key: 'links', unreadable: 'Séries no AnimesFHD ilegíveis' })
    } catch (error: unknown) {
      throw new SeriesLinksFileError((error as Error).message, { cause: error })
    }
  }

  private async write(links: SeriesLink[]): Promise<void> {
    try {
      await writeJsonFile(this.path, { links })
    } catch (error: unknown) {
      throw new SeriesLinksFileError(`não consegui gravar a Série no AnimesFHD: ${(error as Error).message}`, { cause: error })
    }
  }

  private change(edit: (links: SeriesLink[]) => SeriesLink[]): Promise<void> {
    const change = this.lastChange.then(async () => this.write(edit(await this.list())))
    // The caller gets the failure; the next change must still run.
    this.lastChange = change.catch(() => {})
    return change
  }
}
