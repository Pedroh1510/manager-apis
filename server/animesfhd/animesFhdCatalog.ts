import { TtlCache } from '../ttlCache.js'
import { ANSWER_TIMEOUT_MS, asList, asRecord, readAddonJson } from './addonJson.js'
import { ANIMESFHD } from './dubbedSources.js'
import type { EntryVideo } from './episodeMatch.js'
import type { SiteClient } from './siteClient.js'
import { AnimesFhdEntryNotFoundError, NoDubbedEpisodeError, type SiteStep } from './siteErrors.js'

export const ADDON_URL = 'https://animesfhd.org/stremio'
export const ENTRY_ID = /^afhd:\d{1,30}$/
/** Of a search and of an entry: both change little, and a whole queue reads the same entry. */
const CACHE_TTL_MS = 6 * 60 * 60 * 1000
const HTTP_NOT_FOUND = 404

export interface EntrySummary {
  /** `afhd:<number>` */
  id: string
  name: string
  /** As the site writes it, e.g. `2021`; empty when it does not say. */
  year: string
  isDubbed: boolean
}

export interface Entry extends Omit<EntrySummary, 'year'> {
  videos: EntryVideo[]
}

export interface ReadOptions {
  /** Asks the site even when there is a copy; the new answer takes its place. */
  refresh?: boolean
}

/** What this server asks the AnimesFHD addon; the fake in server/test implements it too. */
export interface AnimesFhdCatalog {
  /** May be some hours old, like `readEntry`. */
  search(text: string, options?: ReadOptions): Promise<EntrySummary[]>
  readEntry(entryId: string, options?: ReadOptions): Promise<Entry>
  /** The signed link of the dubbed player; it expires, so it is asked right before the download and never kept. Throws NoDubbedEpisodeError without one. */
  readVideoUrl(videoId: string, signal: AbortSignal): Promise<string>
}

const isDubbedText = (text: unknown): boolean => typeof text === 'string' && /dublado/i.test(text)

function toSummary(raw: unknown): EntrySummary[] {
  const { id, name, releaseInfo } = asRecord(raw)
  if (typeof id !== 'string' || !ENTRY_ID.test(id) || typeof name !== 'string') return []
  return [{ id, name, year: typeof releaseInfo === 'string' ? releaseInfo : '', isDubbed: isDubbedText(name) }]
}

/** The id goes into the address of the next request, so only the known shape passes. */
function toVideo(raw: unknown, entryId: string): EntryVideo[] {
  const { id, title, season, episode } = asRecord(raw)
  const isOfEntry = typeof id === 'string' && id.startsWith(`${entryId}:`) && /^\d{1,30}$/.test(id.slice(entryId.length + 1))
  if (!isOfEntry || !Number.isInteger(season) || !Number.isInteger(episode)) return []
  return [{ id, title: typeof title === 'string' ? title : '', season: season as number, episode: episode as number }]
}

/**
 * The public Stremio addon of AnimesFHD.
 * @example await new AddonCatalog(ADDON_URL, site).search('duke of death')
 */
export class AddonCatalog implements AnimesFhdCatalog {
  private readonly searches: TtlCache<EntrySummary[]>
  private readonly entries: TtlCache<Entry>

  /** Only the tests change `now`. */
  constructor(private readonly url: string, private readonly site: SiteClient, now: () => number = Date.now) {
    this.searches = new TtlCache(now)
    this.entries = new TtlCache(now)
  }

  search(text: string, { refresh = false }: ReadOptions = {}): Promise<EntrySummary[]> {
    const key = text.trim().toLowerCase()
    if (refresh) this.searches.forget(key)
    return this.searches.get(key, () => this.fetchSearch(text.trim()), () => CACHE_TTL_MS)
  }

  readEntry(entryId: string, { refresh = false }: ReadOptions = {}): Promise<Entry> {
    if (refresh) this.entries.forget(entryId)
    return this.entries.get(entryId, () => this.fetchEntry(entryId), () => CACHE_TTL_MS)
  }

  private async fetchSearch(text: string): Promise<EntrySummary[]> {
    const { metas } = asRecord(await this.getJson('catalogo', `/catalog/series/afhd-populares/search=${encodeURIComponent(text)}.json`))
    return asList(metas, ANIMESFHD, 'busca').flatMap(toSummary).sort((a, b) => Number(b.isDubbed) - Number(a.isDubbed))
  }

  async readVideoUrl(videoId: string, signal: AbortSignal): Promise<string> {
    const { streams } = asRecord(await this.getJson('link', `/stream/series/${videoId}.json`, { signal }))
    const dubbed = asList(streams, ANIMESFHD, 'lista de players').map(asRecord).find(({ title, url }) => isDubbedText(title) && typeof url === 'string')
    if (!dubbed) throw new NoDubbedEpisodeError('o episódio não tem player dublado no AnimesFHD')
    return dubbed.url as string
  }

  private async fetchEntry(entryId: string): Promise<Entry> {
    const notFound = () => new AnimesFhdEntryNotFoundError(entryId)
    const { meta } = asRecord(await this.getJson('episodios', `/meta/series/${entryId}.json`, { notFound }))
    const { name, videos } = asRecord(meta)
    if (typeof name !== 'string') throw notFound()
    return { id: entryId, name, isDubbed: isDubbedText(name), videos: asList(videos, ANIMESFHD, 'lista de episódios').flatMap((video) => toVideo(video, entryId)) }
  }

  private getJson(step: SiteStep, path: string, { signal, notFound }: { signal?: AbortSignal; notFound?: () => Error } = {}): Promise<unknown> {
    return this.site.request(`${this.url}${path}`, { step, signal, timeoutMs: ANSWER_TIMEOUT_MS }, async (res) => {
      if (res.statusCode === HTTP_NOT_FOUND && notFound) throw notFound()
      return readAddonJson(res, ANIMESFHD)
    })
  }
}
