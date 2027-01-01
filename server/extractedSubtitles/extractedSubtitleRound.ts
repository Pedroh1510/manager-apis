import { basename, dirname, join } from 'node:path'
import { listTranslatedModeSeries } from '../languageMode/translatedSeries.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { findExtractedSubtitles, removableLanguages, type ExtractedSubtitle } from './extractedSubtitle.js'
import type { SeriesFile, SeriesFiles, SeriesFilesGateway } from './seriesFilesGateway.js'
import type { SubtitleFiles } from './subtitleFiles.js'

export interface ExtractedSubtitleDeps {
  sonarr: SonarrGateway
  library: SeriesFilesGateway
  files: SubtitleFiles
  logger: JsonLogger
}

interface Tally {
  deleted: number
  failed: number
}

const NOTHING: Tally = { deleted: 0, failed: 0 }
const add = (a: Tally, b: Tally): Tally => ({ deleted: a.deleted + b.deleted, failed: a.failed + b.failed })
const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * One round over the series in the "Legenda EN + tradução" mode: Lingarr extracts every embedded subtitle beside the video,
 * and the copies that are neither English nor Portuguese are deleted. Never rejects.
 * @example await cleanExtractedSubtitles({ sonarr, library, files, logger })
 */
export async function cleanExtractedSubtitles(deps: ExtractedSubtitleDeps): Promise<void> {
  const { files, logger, sonarr } = deps
  try {
    await files.assertReady()
    const seriesIds = await listTranslatedModeSeries(sonarr)
    let total = NOTHING
    for (const seriesId of seriesIds) total = add(total, await cleanSeries(deps, seriesId))
    logger.info('extracted subtitles round', { series: seriesIds.size, ...total })
  } catch (error: unknown) {
    logger.error('extracted subtitles round failed', { reason: reasonOf(error) })
  }
}

async function cleanSeries(deps: ExtractedSubtitleDeps, seriesId: number): Promise<Tally> {
  const series = await readSeries(deps, seriesId)
  if (!series) return { deleted: 0, failed: 1 }
  let total = NOTHING
  for (const file of series.files) total = add(total, await cleanFile(deps, series, file))
  return total
}

async function readSeries({ library, logger }: ExtractedSubtitleDeps, seriesId: number): Promise<SeriesFiles | null> {
  try {
    return await library.readSeriesFiles(seriesId)
  } catch (error: unknown) {
    logger.error('extracted subtitles series failed', { seriesId, reason: reasonOf(error) })
    return null
  }
}

async function cleanFile(deps: ExtractedSubtitleDeps, series: SeriesFiles, file: SeriesFile): Promise<Tally> {
  // Most files have nothing to delete, and this spares the disk.
  if (removableLanguages(file.subtitles).size === 0) return NOTHING
  let extracted: ExtractedSubtitle[]
  try {
    extracted = findExtractedSubtitles(file.subtitles, basename(file.path), await deps.files.listBeside(file, series.path))
  } catch (error: unknown) {
    deps.logger.error('extracted subtitles not checked', { path: file.path, series: series.title, episode: file.episode, reason: reasonOf(error) })
    return { deleted: 0, failed: 1 }
  }
  let total = NOTHING
  for (const { name, language } of extracted) {
    const context = { path: join(dirname(file.path), name), language, series: series.title, episode: file.episode }
    total = add(total, await removeFile(deps, context))
  }
  return total
}

async function removeFile({ files, logger }: ExtractedSubtitleDeps, context: { path: string; language: string; series: string; episode: string }): Promise<Tally> {
  try {
    await files.remove(context.path)
    logger.info('extracted subtitle deleted', context)
    return { deleted: 1, failed: 0 }
  } catch (error: unknown) {
    logger.error('extracted subtitle not deleted', { ...context, reason: reasonOf(error) })
    return { deleted: 0, failed: 1 }
  }
}
