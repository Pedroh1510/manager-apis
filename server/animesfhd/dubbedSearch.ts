import type { NumberedEpisode, SeriesNumbering } from '../sonarr/seriesNumbering.js'
import type { AnimesFhdCatalog } from './animesFhdCatalog.js'
import { ANIMESFHD, FENIXFLIX, type DubbedSourceId } from './dubbedSources.js'
import { matchEpisodes } from './episodeMatch.js'
import type { FenixFlixCatalog } from './fenixFlixCatalog.js'
import type { SeriesLink, SeriesLinks } from './seriesLinks.js'
import type { SiteClient } from './siteClient.js'
import { NoDubbedEpisodeError, SiteBlockedError } from './siteErrors.js'

export interface DubbedSearchDeps {
  fenixFlix: { catalog: FenixFlixCatalog; site: SiteClient }
  /** The reserve. */
  animesFhd: {
    catalog: AnimesFhdCatalog
    links: SeriesLinks
    site: SiteClient
    /** ANIMESFHD_ACCESS_TOKEN, or null. */
    accessToken: string | null
  }
}

export interface WantedEpisode {
  seriesId: number
  numbering: SeriesNumbering
  episode: NumberedEpisode
  /** Where to start. */
  source: DubbedSourceId
}

/** Where the MP4 is and who asks for it. */
export interface DubbedVideo {
  url: string
  site: SiteClient
  accessToken: string | null
}

/** Why a series without an IMDb id and without a link has nowhere to download from. */
export const NO_SOURCE = `a série não tem id do IMDb no Sonarr, então o ${FENIXFLIX.name} não serve, e não está ligada ao ${ANIMESFHD.name}`

async function findInAnimesFhd({ animesFhd }: DubbedSearchDeps, link: SeriesLink, { numbering, episode }: WantedEpisode, signal: AbortSignal): Promise<DubbedVideo> {
  const { catalog, site, accessToken } = animesFhd
  const entry = await catalog.readEntry(link.entryId)
  const match = matchEpisodes(entry.videos, numbering).find((item) => item.episode?.id === episode.id)
  if (!match) throw new NoDubbedEpisodeError(`o ${ANIMESFHD.name} não tem este episódio (id ${episode.id})`)
  return { url: await catalog.readVideoUrl(match.video.id, signal), site, accessToken }
}

/** Only after FenixFlix answered that it has no dubbed stream. A pause or limit of the reserve is not a failure here. */
async function findInReserve(deps: DubbedSearchDeps, wanted: WantedEpisode, signal: AbortSignal, onSource: (source: DubbedSourceId) => void): Promise<DubbedVideo> {
  const missing = `o ${FENIXFLIX.name} não tem este episódio dublado`
  const link = await deps.animesFhd.links.find(wanted.seriesId)
  if (!link) throw new NoDubbedEpisodeError(`${missing} e a série não está ligada ao ${ANIMESFHD.name}`)
  try {
    deps.animesFhd.site.assertOpen('video')
    onSource(ANIMESFHD.id)
    return await findInAnimesFhd(deps, link, wanted, signal)
  } catch (error: unknown) {
    if (error instanceof SiteBlockedError) throw new NoDubbedEpisodeError(`${missing} e a reserva não pôde ser usada: ${error.message}`)
    if (error instanceof NoDubbedEpisodeError) throw new NoDubbedEpisodeError(`${missing}, nem o ${ANIMESFHD.name}`)
    throw error
  }
}

/**
 * The dubbed video of an episode: FenixFlix first, AnimesFHD only when FenixFlix answers that it has none. A failure of
 * FenixFlix goes to the caller and never reaches the reserve. `onSource` is told when the reserve is asked.
 * @example const { url, site } = await findDubbedVideo(deps, { seriesId, numbering, episode, source: 'fenixflix' }, signal, show)
 */
export async function findDubbedVideo(deps: DubbedSearchDeps, wanted: WantedEpisode, signal: AbortSignal, onSource: (source: DubbedSourceId) => void): Promise<DubbedVideo> {
  const { seriesId, numbering: { imdbId }, episode: { seasonNumber, episodeNumber }, source } = wanted
  if (source === FENIXFLIX.id && imdbId !== null) {
    const { catalog, site } = deps.fenixFlix
    const url = await catalog.findDubbedUrl({ imdbId, seasonNumber, episodeNumber }, signal)
    return url === null ? findInReserve(deps, wanted, signal, onSource) : { url, site, accessToken: null }
  }
  const link = await deps.animesFhd.links.find(seriesId)
  if (!link) throw new NoDubbedEpisodeError(NO_SOURCE)
  return findInAnimesFhd(deps, link, wanted, signal)
}
