import { parse } from 'node:path'
import { requestsOf } from '../episodeSubtitles/episodeSubtitles.js'
import { findEnglishFile, takeSnapshot, type SeriesSubtitlesDeps, type SubtitleSnapshot } from '../episodeSubtitles/seriesSubtitles.js'
import type { LingarrGateway } from '../lingarr/lingarrGateway.js'
import { SonarrNotFoundError } from '../sonarr/sonarrGateway.js'
import { judgeTranslatedEpisode, type EpisodeOnDisk, type TranslatedEpisodeVerdict } from './translatedEpisodeVerdict.js'
import type { TranslatedEpisode, TranslatedEpisodes, TranslationRequestKind } from './translatedEpisodes.js'

export interface TranslatedEpisodeRoundDeps extends SeriesSubtitlesDeps {
  lingarr: LingarrGateway
  episodes: TranslatedEpisodes
  now?: () => Date
}

/** The file of an episode, with what is needed to ask for its translation. */
interface EpisodeFile {
  disk: EpisodeOnDisk
  path: string
  englishPath: string | undefined
  lingarrId: number | undefined
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * One round over the "Episódios com tradução": asks Lingarr for the files already imported and forgets the episodes that
 * have a pt subtitle. The series is never marked in Lingarr. Never rejects.
 * @example await translateMarkedEpisodes({ episodes, sonarr, library, folder, lingarr, logger })
 */
export async function translateMarkedEpisodes(deps: TranslatedEpisodeRoundDeps): Promise<void> {
  try {
    const entries = await deps.episodes.list()
    let isAnyStale = false
    for (const seriesId of new Set(entries.map((entry) => entry.seriesId))) {
      // nosemgrep: own-await-in-loop — one series at a time, since each one reads Sonarr, the disk and Lingarr in full
      if (await checkSeries(deps, seriesId, entries.filter((entry) => entry.seriesId === seriesId))) isAnyStale = true
    }
    // Lingarr copies the whole library at once, so one request serves every stale episode of the next round.
    if (isAnyStale) await deps.lingarr.syncShows()
  } catch (error: unknown) {
    deps.logger.error('translated episodes round failed', { reason: reasonOf(error) })
  }
}

/** Whether Lingarr still has the old file of some episode. */
async function checkSeries(deps: TranslatedEpisodeRoundDeps, seriesId: number, entries: TranslatedEpisode[]): Promise<boolean> {
  try {
    await deps.sonarr.readSeriesProfile(seriesId)
    const snapshot = await takeSnapshot(deps, seriesId)
    // Without one of the sources a subtitle or a running translation may be missing from the picture.
    if (snapshot.warnings.length > 0) throw new Error(snapshot.warnings.join('; '))
    let isAnyStale = false
    for (const entry of entries) if (await checkEpisode(deps, snapshot, entry)) isAnyStale = true
    return isAnyStale
  } catch (error: unknown) {
    if (error instanceof SonarrNotFoundError) await forget(deps, entries)
    else deps.logger.error('translated episodes not checked', { seriesId, reason: reasonOf(error) })
    return false
  }
}

async function forget(deps: TranslatedEpisodeRoundDeps, entries: TranslatedEpisode[]): Promise<void> {
  for (const entry of entries) await deps.episodes.remove(entry)
}

async function checkEpisode(deps: TranslatedEpisodeRoundDeps, snapshot: SubtitleSnapshot, entry: TranslatedEpisode): Promise<boolean> {
  const file = findEpisodeFile(snapshot, entry.episodeId)
  const now = deps.now?.() ?? new Date()
  const verdict = judgeTranslatedEpisode(entry, file?.disk ?? null, now)
  if (file && verdict.kind === 'ask') return ask(deps, snapshot, { entry, file, kind: verdict.request, now })
  if (verdict.kind === 'done') {
    await deps.episodes.remove(entry)
    deps.logger.info('translated episode done', { title: entry.title })
    return false
  }
  const withoutEnglish = file ? lackOfEnglish(entry, file.disk.fileId, verdict, now) : null
  if (withoutEnglish !== entry.withoutEnglish) await deps.episodes.update({ ...entry, withoutEnglish })
  return false
}

/** Keeps the record of the same file, so its date stays. */
function lackOfEnglish(entry: TranslatedEpisode, fileId: number, verdict: TranslatedEpisodeVerdict, now: Date): TranslatedEpisode['withoutEnglish'] {
  if (verdict.kind !== 'without_english') return null
  const current = entry.withoutEnglish
  return current?.fileId === fileId && current.reason === verdict.reason ? current : { fileId, reason: verdict.reason, since: now.toISOString() }
}

function findEpisodeFile({ files, paths, episodes, translations }: SubtitleSnapshot, episodeId: number): EpisodeFile | null {
  const file = files.find(({ episodeIds }) => episodeIds.includes(episodeId))
  const subtitles = episodes.find((episode) => episode.episodeId === episodeId)
  if (!file || !subtitles) return null
  const englishPath = findEnglishFile(file, paths)
  const lingarrId = translations?.episodeIds.get(episodeId)
  const lastRequestId = Math.max(0, ...requestsOf(file.episodeIds, translations).map(({ id }) => id))
  const canSendFile = englishPath !== undefined && lingarrId !== undefined
  return { disk: { fileId: file.id, isRead: file.subtitles !== null, pt: subtitles.pt, en: subtitles.en, canSendFile, lastRequestId }, path: file.path, englishPath, lingarrId }
}

interface Ask {
  entry: TranslatedEpisode
  file: EpisodeFile
  kind: TranslationRequestKind
  now: Date
}

/** Whether nothing was asked because Lingarr still has the old file: the extraction would look for it and find nothing. */
async function ask(deps: TranslatedEpisodeRoundDeps, { series }: SubtitleSnapshot, { entry, file, kind, now }: Ask): Promise<boolean> {
  const { episodes, lingarr, logger } = deps
  if (kind === 'extract') {
    const known = await lingarr.readEpisodeFileName(series, entry.episodeId)
    if (known !== null && known !== parse(file.path).name) return true
  }
  // Recorded first: when it cannot be saved this throws, and no file is asked for again every round.
  await episodes.update({ ...entry, withoutEnglish: null, request: { fileId: file.disk.fileId, kind, at: now.toISOString(), lastRequestId: file.disk.lastRequestId } })
  try {
    if (kind === 'file' && file.englishPath !== undefined && file.lingarrId !== undefined) await lingarr.translateFile(file.lingarrId, file.englishPath)
    else await lingarr.extractAndTranslate(series, entry.episodeId)
    logger.info('translated episode asked', { title: entry.title, kind })
  } catch (error: unknown) {
    await episodes.update(entry)
    logger.error('translated episode not asked', { title: entry.title, reason: reasonOf(error) })
  }
  return false
}
