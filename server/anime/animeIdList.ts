import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AnimeListConfig } from '../config.js'
import { describeFetchFailure } from '../describeFetchFailure.js'
import type { JsonLogger } from '../logger.js'

/** Where an AniList anime lives on TheTVDB, the ids Sonarr uses. */
export interface TvdbSeason {
  tvdbId: number
  seasonNumber: number
}

/** AniList id → TheTVDB series and season. */
export type AnimeIdMap = ReadonlyMap<number, TvdbSeason>

/** What the routes need from the id list; the fake in server/test implements it too. */
export interface AnimeIdSource {
  /** Never rejects: empty when there is no copy at all. */
  read(): Promise<AnimeIdMap>
}

export interface AnimeIdListDeps {
  now(): number
  fetch: typeof fetch
  timeoutMs: number
}

interface ListCopy {
  downloadedAt: number
  ids: AnimeIdMap
}

/** The disk copy keeps only the reduced map, a few hundred KB instead of 6 MB. */
interface SavedList {
  downloadedAt: number
  ids: [number, TvdbSeason][]
}

const HOUR_MS = 60 * 60 * 1000
export const ANIME_LIST_MAX_AGE_MS = 24 * HOUR_MS
/** After a failure, so an offline GitHub is not asked again on every request. */
export const ANIME_LIST_RETRY_MS = HOUR_MS
export const ANIME_LIST_TIMEOUT_MS = 30000
const FILE_NAME = 'anime-ids.json'
const DEFAULT_SEASON = 1

const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0

function toEntry(raw: unknown): [number, TvdbSeason] | null {
  const entry = raw as { anilist_id?: unknown; tvdb_id?: unknown; season?: { tvdb?: unknown } | null } | null
  if (!isId(entry?.anilist_id) || !isId(entry.tvdb_id)) return null
  // 0 is a real season: Sonarr's specials.
  const seasonNumber = Number.isInteger(entry.season?.tvdb) ? (entry.season?.tvdb as number) : DEFAULT_SEASON
  return [entry.anilist_id, { tvdbId: entry.tvdb_id, seasonNumber }]
}

/**
 * Reduces Fribb/anime-lists to the ids used here; throws when `raw` is not that list.
 * @example toAnimeIdMap([{ anilist_id: 397, tvdb_id: 72025, season: { tvdb: 3 } }]).get(397) // { tvdbId: 72025, seasonNumber: 3 }
 */
export function toAnimeIdMap(raw: unknown): AnimeIdMap {
  if (!Array.isArray(raw)) throw new Error(`lista de animes inválida: esperado array, recebido ${typeof raw}`)
  const entries = raw.map(toEntry).filter((entry) => entry !== null)
  if (entries.length === 0) throw new Error(`lista de animes inválida: nenhuma das ${raw.length} entradas tem anilist_id e tvdb_id`)
  return new Map(entries)
}

/**
 * Fribb/anime-lists, downloaded on demand at most once a day, with the last good copy on disk.
 * An old copy answers at once while the new one downloads; only the very first read waits.
 * @example const ids = await new DailyAnimeIdList(config.animeList, logger).read()
 */
export class DailyAnimeIdList implements AnimeIdSource {
  private readonly deps: AnimeIdListDeps
  private readonly path: string
  private copy: ListCopy | null = null
  private diskRead: Promise<void> | null = null
  private download: Promise<void> | null = null
  private nextAttemptAt = 0

  constructor(private readonly config: AnimeListConfig, private readonly logger: JsonLogger, deps: Partial<AnimeIdListDeps> = {}) {
    this.deps = { now: Date.now, fetch: (input, init) => fetch(input, init), timeoutMs: ANIME_LIST_TIMEOUT_MS, ...deps }
    this.path = join(config.dataDir, FILE_NAME)
  }

  async read(): Promise<AnimeIdMap> {
    this.diskRead ??= this.loadFromDisk()
    await this.diskRead
    const download = this.refreshIfOld()
    if (!this.copy) await download
    return this.copy?.ids ?? new Map()
  }

  private refreshIfOld(): Promise<void> | null {
    if (this.download) return this.download
    const now = this.deps.now()
    const isFresh = this.copy !== null && now - this.copy.downloadedAt < ANIME_LIST_MAX_AGE_MS
    if (isFresh || now < this.nextAttemptAt) return null
    this.download = this.refresh().finally(() => (this.download = null))
    return this.download
  }

  /** Never rejects: it also runs with nobody waiting for it. */
  private async refresh(): Promise<void> {
    try {
      const ids = await this.fetchIds()
      this.copy = { downloadedAt: this.deps.now(), ids }
      this.logger.info('anime id list downloaded', { entries: ids.size })
    } catch (error: unknown) {
      this.nextAttemptAt = this.deps.now() + ANIME_LIST_RETRY_MS
      this.logger.error('anime id list download failed', { url: this.config.url, reason: describeFetchFailure(error), hasCopy: this.copy !== null })
      return
    }
    await this.saveToDisk(this.copy)
  }

  private async fetchIds(): Promise<AnimeIdMap> {
    const res = await this.deps.fetch(this.config.url, { signal: AbortSignal.timeout(this.deps.timeoutMs) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return toAnimeIdMap(await res.json())
  }

  private async loadFromDisk(): Promise<void> {
    try {
      const saved = JSON.parse(await readFile(this.path, 'utf8')) as SavedList
      this.copy = { downloadedAt: saved.downloadedAt, ids: new Map(saved.ids) }
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      this.logger.error('anime id list disk copy unreadable', { path: this.path, reason: String(error) })
    }
  }

  /** Written aside and renamed, so a crash midway never leaves half a file. */
  private async saveToDisk({ downloadedAt, ids }: ListCopy): Promise<void> {
    const saved: SavedList = { downloadedAt, ids: [...ids] }
    const partialPath = `${this.path}.partial`
    try {
      await mkdir(this.config.dataDir, { recursive: true })
      await writeFile(partialPath, JSON.stringify(saved))
      await rename(partialPath, this.path)
    } catch (error: unknown) {
      this.logger.error('anime id list not saved', { path: this.path, reason: String(error) })
    }
  }
}
