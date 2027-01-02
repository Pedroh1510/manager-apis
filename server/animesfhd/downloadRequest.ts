import { languageModeOf, ProfileWithoutModeError } from '../languageMode/languageMode.js'
import { profileNameIn } from '../languageMode/seriesLanguageMode.js'
import { SPECIALS_SEASON } from '../sonarr/seriesDetail.js'
import type { NumberedEpisode, SeriesNumbering } from '../sonarr/seriesNumbering.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import type { AnimesFhd } from './animesFhd.js'
import type { DownloadRequest } from './animesFhdInput.js'
import { NO_SOURCE } from './dubbedSearch.js'
import type { DubbedSourceId } from './dubbedSources.js'
import { matchEpisodes } from './episodeMatch.js'

/** The series or the episode cannot be downloaded dubbed (409). */
export class NothingToDownloadError extends Error {}

async function assertDubbedMode(sonarr: SonarrGateway, seriesId: number): Promise<void> {
  const profileName = profileNameIn(await sonarr.readSeriesProfile(seriesId))
  try {
    if (languageModeOf(profileName) === 'dubbed') return
  } catch (error: unknown) {
    if (!(error instanceof ProfileWithoutModeError)) throw error
  }
  throw new NothingToDownloadError(`a série não está no Modo de idioma Dublado (perfil "${profileName}" no Sonarr)`)
}

function assertWanted(episodes: NumberedEpisode[], episodeId: number): void {
  const episode = episodes.find(({ id }) => id === episodeId)
  if (!episode) throw new NothingToDownloadError(`a série não tem o episódio de id ${episodeId}`)
  const code = `${episode.seasonNumber}x${episode.episodeNumber}`
  if (episode.seasonNumber === SPECIALS_SEASON) throw new NothingToDownloadError(`especiais (temporada 0) não são baixados, como o episódio ${code}: a numeração do IMDb não é a do Sonarr`)
  if (episode.state === 'downloaded') throw new NothingToDownloadError(`o episódio ${code} já tem arquivo`)
  if (!episode.monitored) throw new NothingToDownloadError(`o episódio ${code} não está monitorado`)
}

const isMissing = ({ state, monitored }: NumberedEpisode) => state === 'missing' && monitored

/** Without the specials, which IMDb numbers in another way. Each one is looked for only when its turn comes. */
function missingInSeries({ title, episodes }: SeriesNumbering): number[] {
  const ids = episodes.filter((episode) => isMissing(episode) && episode.seasonNumber !== SPECIALS_SEASON).sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber).map(({ id }) => id)
  if (ids.length === 0) throw new NothingToDownloadError(`nenhum episódio faltando e monitorado em ${title}`)
  return ids
}

/** Only what the entry has, in its order. */
async function missingInEntry({ catalog }: AnimesFhd, entryId: string, numbering: SeriesNumbering): Promise<number[]> {
  const entry = await catalog.readEntry(entryId)
  const ids = matchEpisodes(entry.videos, numbering).flatMap(({ episode }) => (episode && isMissing(episode) ? [episode.id] : []))
  if (ids.length === 0) throw new NothingToDownloadError(`nenhum episódio faltando e monitorado está no AnimesFHD (${entry.videos.length} episódios em ${entry.name})`)
  return ids
}

/**
 * Which episodes to put in the queue and at which source they start: FenixFlix, or AnimesFHD when Sonarr has no IMDb
 * id. It never asks FenixFlix. Throws when the series is not in the dubbed mode or that source is blocked.
 * @example const { source, episodeIds } = await chooseDownloads(dubbed, sonarr, 7, { allMissing: true })
 */
export async function chooseDownloads(dubbed: AnimesFhd, sonarr: SonarrGateway, seriesId: number, request: DownloadRequest): Promise<{ source: DubbedSourceId; episodeIds: number[] }> {
  const [numbering] = await Promise.all([sonarr.getSeriesNumbering(seriesId), assertDubbedMode(sonarr, seriesId)])
  const source = numbering.imdbId === null ? 'animesfhd' : 'fenixflix'
  const link = source === 'animesfhd' ? await dubbed.links.find(seriesId) : null
  if (source === 'animesfhd' && !link) throw new NothingToDownloadError(NO_SOURCE)
  dubbed.limits[source].assertOpen('video')
  if ('episodeId' in request) {
    assertWanted(numbering.episodes, request.episodeId)
    return { source, episodeIds: [request.episodeId] }
  }
  return { source, episodeIds: link ? await missingInEntry(dubbed, link.entryId, numbering) : missingInSeries(numbering) }
}
