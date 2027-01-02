import { profileNameIn } from '../languageMode/seriesLanguageMode.js'
import { isTranslatedMode } from '../languageMode/translatedSeries.js'
import { episodeCodeOf } from '../sonarr/episodeFiles.js'
import { SonarrEpisodeNotFoundError, type SonarrGateway } from '../sonarr/sonarrGateway.js'
import type { TranslatedEpisode, TranslatedEpisodes } from './translatedEpisodes.js'

export interface EpisodeToTranslate {
  seriesId: number
  episodeId: number
}

export interface MarkedGrabDeps {
  sonarr: SonarrGateway
  /** null without Lingarr, without the series folder or when no round runs in this server. */
  translatedEpisodes: TranslatedEpisodes | null
}

/** No round would ask for the translation (503). */
export class TranslationOffError extends Error {
  constructor() {
    super('Nada foi baixado: este servidor não traduz episódios (falta LINGARR_URL, SONARR_SERIES_DIR ou SCHEDULED_ROUNDS)')
  }
}

/** The list cannot be read or written (500); the message says whether the download started. */
export class TranslatedEpisodesFileError extends Error {
  constructor(outcome: string, cause: unknown) {
    super(`${outcome}: ${cause instanceof Error ? cause.message : String(cause)}`, { cause })
  }
}

/**
 * Grabs a release and puts its episode in the list of "Episódios com tradução". A Série com tradução is not put there,
 * since Lingarr already translates it.
 * @example await grabForTranslation(deps, { seriesId: 7, episodeId: 30 }, () => sonarr.grabRelease(guid, indexerId))
 */
export async function grabForTranslation({ sonarr, translatedEpisodes }: MarkedGrabDeps, target: EpisodeToTranslate, grab: () => Promise<void>): Promise<void> {
  if (isTranslatedMode(profileNameIn(await sonarr.readSeriesProfile(target.seriesId)))) return grab()
  if (!translatedEpisodes) throw new TranslationOffError()
  const entry = await describeEpisode(sonarr, target)
  // Found out before the download, which cannot be undone here.
  await translatedEpisodes.list().catch((error: unknown) => {
    throw new TranslatedEpisodesFileError('Nada foi baixado', error)
  })
  await grab()
  await translatedEpisodes.add(entry).catch((error: unknown) => {
    throw new TranslatedEpisodesFileError('O download começou, mas o episódio não entrou na lista de tradução', error)
  })
}

async function describeEpisode(sonarr: SonarrGateway, { seriesId, episodeId }: EpisodeToTranslate): Promise<TranslatedEpisode> {
  const { title, seasons } = await sonarr.getSeriesDetail(seriesId)
  const season = seasons.find(({ episodes }) => episodes.some(({ id }) => id === episodeId))
  const episode = season?.episodes.find(({ id }) => id === episodeId)
  if (!season || !episode) throw new SonarrEpisodeNotFoundError(episodeId)
  const code = episodeCodeOf([{ seasonNumber: season.seasonNumber, episodeNumber: episode.episodeNumber }])
  return { seriesId, episodeId, title: `${title} - ${code}`, replacedFileId: episode.file?.id ?? null, markedAt: new Date().toISOString(), request: null, withoutEnglish: null }
}
