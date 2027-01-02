import type { SeriesFile, SeriesFilesGateway } from '../extractedSubtitles/seriesFilesGateway.js'
import type { SeriesFolder } from '../extractedSubtitles/subtitleFiles.js'
import { profileNameIn } from '../languageMode/seriesLanguageMode.js'
import { isTranslatedMode } from '../languageMode/translatedSeries.js'
import { LingarrGatewayError, LingarrShowNotFoundError, type LingarrGateway, type SeriesRef } from '../lingarr/lingarrGateway.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { buildEpisodeSubtitles, summarizeSubtitles, type EpisodeSubtitles, type SeriesTranslations, type SubtitleSummary } from './episodeSubtitles.js'
import { externalSubtitlesOf } from './subtitleFile.js'

export interface SeriesSubtitlesDeps {
  sonarr: SonarrGateway
  library: SeriesFilesGateway
  /** null when SONARR_SERIES_DIR is absent. */
  folder: SeriesFolder | null
  /** null when LINGARR_URL is absent. */
  lingarr: LingarrGateway | null
  logger: JsonLogger
}

/** Answer of `GET /api/episode-subtitles/series/:id` */
export interface SeriesSubtitles {
  episodes: EpisodeSubtitles[]
  summary: SubtitleSummary
  /** What could not be read, ready for the screen. */
  warnings: string[]
}

/** The episode has no file, already has pt, is on its way, lacks English or its series is in another mode (409). */
export class EpisodeNotTranslatableError extends Error {
  constructor(episodeId: number) {
    super(`o episódio ${episodeId} não pode ser traduzido: o estado das legendas mudou`)
  }
}

export const LINGARR_DOWN = 'Lingarr indisponível'
export const FOLDER_NOT_READ = 'Pasta da série não lida: só as legendas embutidas aparecem'

/** Everything read about the subtitles of a series at one moment. */
export interface SubtitleSnapshot extends SeriesSubtitles {
  series: SeriesRef
  files: SeriesFile[]
  /** Empty when the folder was not read; `warnings` says so. */
  paths: string[]
  translations: SeriesTranslations | null
  lingarrError: LingarrGatewayError | null
}

/**
 * The subtitles of every episode with a file. Sonarr is required; the folder and Lingarr only add a warning when they fail.
 * @example (await readSeriesSubtitles(deps, 217)).summary // { withPortuguese: 3, total: 12, nothingToTranslate: 0 }
 */
export async function readSeriesSubtitles(deps: SeriesSubtitlesDeps, seriesId: number): Promise<SeriesSubtitles> {
  const { episodes, summary, warnings } = await takeSnapshot(deps, seriesId)
  return { episodes, summary, warnings }
}

/**
 * Asks Lingarr for one episode, after checking again that it can be translated.
 * @example await translateEpisode(deps, 217, 30)
 */
export async function translateEpisode(deps: SeriesSubtitlesDeps, seriesId: number, episodeId: number): Promise<void> {
  const { series, files, paths, episodes, translations, lingarrError } = await takeSnapshot(deps, seriesId)
  if (lingarrError) throw lingarrError
  const file = files.find(({ episodeIds }) => episodeIds.includes(episodeId))
  const canTranslate = episodes.some((episode) => episode.episodeId === episodeId && episode.canTranslate)
  if (!deps.lingarr || !file || !canTranslate) throw new EpisodeNotTranslatableError(episodeId)
  const lingarrId = translations?.episodeIds.get(episodeId)
  const englishPath = findEnglishFile(file, paths)
  // Lingarr only translates files on disk, so an embedded subtitle needs its extraction first.
  if (englishPath && lingarrId !== undefined) return deps.lingarr.translateFile(lingarrId, englishPath)
  await deps.lingarr.extractAndTranslate(series, episodeId)
}

/**
 * The English subtitle beside the video: the full one before the one for the hearing impaired.
 * @example findEnglishFile(file, paths) // '/tv/Primal/S01E01.en.srt'
 */
export function findEnglishFile(file: SeriesFile, paths: string[]): string | undefined {
  const english = externalSubtitlesOf(file.path, paths).filter(({ language }) => language === 'en')
  return (english.find(({ isHearingImpaired }) => !isHearingImpaired) ?? english[0])?.path
}

/**
 * Reads Sonarr, the folder and Lingarr; only Sonarr is required.
 * @example const { files, warnings } = await takeSnapshot(deps, 217)
 */
export async function takeSnapshot(deps: SeriesSubtitlesDeps, seriesId: number): Promise<SubtitleSnapshot> {
  const [{ path, files }, profile] = await Promise.all([deps.library.readSeriesFiles(seriesId), deps.sonarr.readSeriesProfile(seriesId)])
  const series = { sonarrId: seriesId, title: profile.title }
  const isTranslated = isTranslatedMode(profileNameIn(profile))
  const [paths, lingarr] = await Promise.all([readFolder(deps, path), readTranslations(deps, series)])
  const episodes = buildEpisodeSubtitles({ files, paths, translations: lingarr.translations, isTranslatedMode: isTranslated })
  const warnings = [...(paths ? [] : [FOLDER_NOT_READ]), ...(lingarr.error ? [LINGARR_DOWN] : [])]
  return {
    series, files, paths: paths ?? [], translations: lingarr.translations, lingarrError: lingarr.error,
    episodes, summary: summarizeSubtitles(episodes, isTranslated), warnings,
  }
}

async function readFolder({ folder, logger }: SeriesSubtitlesDeps, seriesPath: string): Promise<string[] | null> {
  if (!folder) return null
  try {
    return await folder.listSeriesFiles(seriesPath)
  } catch (error: unknown) {
    logger.error('series folder read failed', { path: seriesPath, reason: error instanceof Error ? error.message : String(error) })
    return null
  }
}

async function readTranslations({ lingarr, logger }: SeriesSubtitlesDeps, series: SeriesRef): Promise<{ translations: SeriesTranslations | null; error: LingarrGatewayError | null }> {
  if (!lingarr) return { translations: null, error: null }
  try {
    const [requests, episodeIds] = await Promise.all([lingarr.listTranslations(), readEpisodeIds(lingarr, series)])
    return { translations: { requests, episodeIds }, error: null }
  } catch (error: unknown) {
    if (!(error instanceof LingarrGatewayError)) throw error
    logger.error('lingarr request failed', { seriesId: series.sonarrId, reason: error.message })
    return { translations: null, error }
  }
}

/** A series Lingarr has not copied from Sonarr yet has no translations. */
async function readEpisodeIds(lingarr: LingarrGateway, series: SeriesRef): Promise<Map<number, number>> {
  try {
    return await lingarr.listSeriesEpisodes(series)
  } catch (error: unknown) {
    if (error instanceof LingarrShowNotFoundError) return new Map()
    throw error
  }
}
