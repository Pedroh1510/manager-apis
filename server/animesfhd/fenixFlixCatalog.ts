import { ANSWER_TIMEOUT_MS, asList, asRecord, readAddonJson } from './addonJson.js'
import { FENIXFLIX } from './dubbedSources.js'
import type { SiteClient } from './siteClient.js'

export const FENIXFLIX_ADDON_URL = 'https://fenixflix.fenixhub.online'

/** As Sonarr numbers it; the addon uses the same season and episode. */
export interface ImdbEpisode {
  /** `tt<number>` */
  imdbId: string
  seasonNumber: number
  episodeNumber: number
}

/** What this server asks the FenixFlix addon. */
export interface FenixFlixCatalog {
  /** The signed link of the first dubbed stream, or null without one; it has a token, so it is never kept nor logged. */
  findDubbedUrl(episode: ImdbEpisode, signal: AbortSignal): Promise<string | null>
}

/** How the addon marks Brazilian audio; the flag keeps out other languages and a title with the word. */
const DUBBED_MARK = /🇧🇷\s*dublado/iu
const SUBTITLED_MARK = /legendado/i

function toDubbedUrl(raw: unknown): string[] {
  const { name, title, description, url } = asRecord(raw)
  const text = [name, title, description].filter((part) => typeof part === 'string').join('\n')
  return typeof url === 'string' && DUBBED_MARK.test(text) && !SUBTITLED_MARK.test(text) ? [url] : []
}

/**
 * The public Stremio addon of FenixFlix. The resolution it announces is not true, so it is not read.
 * @example await new FenixFlixAddon(FENIXFLIX_ADDON_URL, site).findDubbedUrl({ imdbId: 'tt13971512', seasonNumber: 1, episodeNumber: 1 }, signal)
 */
export class FenixFlixAddon implements FenixFlixCatalog {
  constructor(private readonly url: string, private readonly site: SiteClient) {}

  findDubbedUrl({ imdbId, seasonNumber, episodeNumber }: ImdbEpisode, signal: AbortSignal): Promise<string | null> {
    const address = `${this.url}/stream/series/${imdbId}:${seasonNumber}:${episodeNumber}.json`
    return this.site.request(address, { step: 'link', signal, timeoutMs: ANSWER_TIMEOUT_MS }, async (res) => {
      // Checked in here, so an answer in another shape is a failure of the site, never "no dubbed stream".
      const { streams } = asRecord(await readAddonJson(res, FENIXFLIX))
      return asList(streams, FENIXFLIX, 'lista de streams').flatMap(toDubbedUrl)[0] ?? null
    })
  }
}
