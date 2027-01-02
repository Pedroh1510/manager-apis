import type { IncomingMessage } from 'node:http'
import { TtlCache } from '../ttlCache.js'
import { AnimesFhdEntryNotFoundError, AnimesFhdError, toAnimesFhdError } from './animesFhdErrors.js'
import type { EntryVideo } from './episodeMatch.js'
import { openUrl, type DestinationPolicy } from './honestHttp.js'
import { assertAccepted } from './siteAnswer.js'

export const ADDON_URL = 'https://animesfhd.org/stremio'
export const ENTRY_ID = /^afhd:\d{1,30}$/
/** A long entry has some hundred bytes per episode. */
export const MAX_ANSWER_BYTES = 5 * 1024 * 1024
const ANSWER_TIMEOUT_MS = 30 * 1000
/** The preview, the save and a whole queue read the same entry. */
const ENTRY_TTL_MS = 10 * 60 * 1000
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

/** What this server asks the AnimesFHD addon; the fake in server/test implements it too. */
export interface AnimesFhdCatalog {
  search(text: string): Promise<EntrySummary[]>
  /** May be some minutes old. */
  readEntry(entryId: string): Promise<Entry>
  /** The signed link of the dubbed player; it expires, so it is asked right before the download. */
  readVideoUrl(videoId: string, signal: AbortSignal): Promise<string>
}

const isDubbedText = (text: unknown): boolean => typeof text === 'string' && /dublado/i.test(text)
const asRecord = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {})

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

function asList(value: unknown, subject: string): unknown[] {
  if (Array.isArray(value)) return value
  throw new AnimesFhdError(`${subject} do AnimesFHD em formato inesperado: recebido ${typeof value}, esperada uma lista`)
}

async function readLimited(res: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of res) {
    size += (chunk as Buffer).length
    if (size > MAX_ANSWER_BYTES) throw new AnimesFhdError(`resposta do AnimesFHD maior que o limite de ${MAX_ANSWER_BYTES} bytes`)
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString()
}

/**
 * The public Stremio addon of AnimesFHD.
 * @example await new AddonCatalog(ADDON_URL, PUBLIC_HTTPS).search('duke of death')
 */
export class AddonCatalog implements AnimesFhdCatalog {
  private readonly entries = new TtlCache<Entry>()

  constructor(private readonly url: string, private readonly policy: DestinationPolicy) {}

  async search(text: string): Promise<EntrySummary[]> {
    const { metas } = asRecord(await this.getJson(`/catalog/series/afhd-populares/search=${encodeURIComponent(text)}.json`))
    return asList(metas, 'busca').flatMap(toSummary).sort((a, b) => Number(b.isDubbed) - Number(a.isDubbed))
  }

  readEntry(entryId: string): Promise<Entry> {
    return this.entries.get(entryId, () => this.fetchEntry(entryId), () => ENTRY_TTL_MS)
  }

  async readVideoUrl(videoId: string, signal: AbortSignal): Promise<string> {
    const { streams } = asRecord(await this.getJson(`/stream/series/${videoId}.json`, { signal }))
    const dubbed = asList(streams, 'lista de players').map(asRecord).find(({ title, url }) => isDubbedText(title) && typeof url === 'string')
    if (!dubbed) throw new AnimesFhdError('o episódio não tem player dublado no AnimesFHD')
    return dubbed.url as string
  }

  private async fetchEntry(entryId: string): Promise<Entry> {
    const notFound = () => new AnimesFhdEntryNotFoundError(entryId)
    const { meta } = asRecord(await this.getJson(`/meta/series/${entryId}.json`, { notFound }))
    const { name, videos } = asRecord(meta)
    if (typeof name !== 'string') throw notFound()
    return { id: entryId, name, isDubbed: isDubbedText(name), videos: asList(videos, 'lista de episódios').flatMap((video) => toVideo(video, entryId)) }
  }

  private async getJson(path: string, { signal: stop, notFound }: { signal?: AbortSignal; notFound?: () => Error } = {}): Promise<unknown> {
    const timeout = AbortSignal.timeout(ANSWER_TIMEOUT_MS)
    const signal = stop ? AbortSignal.any([stop, timeout]) : timeout
    const res = await openUrl(`${this.url}${path}`, { signal, policy: this.policy })
    try {
      if (res.statusCode === HTTP_NOT_FOUND && notFound) throw notFound()
      await assertAccepted(res, () => true, '')
      return parseJson(await readLimited(res))
    } catch (error: unknown) {
      throw toAnimesFhdError(error, 'AnimesFHD', signal)
    } finally {
      res.destroy()
    }
  }
}

function parseJson(text: string): unknown {
  try {
    // nosemgrep: own-unvalidated-json-parse — typed as unknown; asRecord, asList, toSummary and toVideo check each field
    return JSON.parse(text)
  } catch {
    throw new AnimesFhdError('resposta do AnimesFHD não é JSON')
  }
}
