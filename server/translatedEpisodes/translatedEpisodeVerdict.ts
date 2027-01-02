import type { EnglishState, PortugueseState } from '../episodeSubtitles/episodeSubtitles.js'
import type { TranslatedEpisode, TranslationRequestKind } from './translatedEpisodes.js'

/** What is known now about the file of a marked episode. */
export interface EpisodeOnDisk {
  fileId: number
  /** false while Sonarr has not read the tracks of the file. */
  isRead: boolean
  pt: PortugueseState
  en: EnglishState
  /** There is an English file beside the video and Lingarr knows the episode. */
  canSendFile: boolean
  /** Lingarr's newest request for the episode; 0 without any. */
  lastRequestId: number
}

export type TranslatedEpisodeVerdict =
  | { kind: 'not_imported' }
  | { kind: 'wait' }
  | { kind: 'done' }
  | { kind: 'ask'; request: TranslationRequestKind }
  | { kind: 'without_english'; reason: string }

/** An extraction takes seconds; with nothing after this long the track is not text or has no language Lingarr knows. */
const EXTRACTION_TIMEOUT_MS = 60 * 60 * 1000

/**
 * What to do about a marked episode; each file is asked for once.
 * @example judgeTranslatedEpisode(entry, disk, new Date()) // { kind: 'ask', request: 'extract' }
 */
export function judgeTranslatedEpisode(entry: TranslatedEpisode, disk: EpisodeOnDisk | null, now: Date): TranslatedEpisodeVerdict {
  if (!disk || disk.fileId === entry.replacedFileId) return { kind: 'not_imported' }
  if (disk.pt === 'embedded' || disk.pt === 'external') return { kind: 'done' }
  if (disk.pt === 'queued' || disk.pt === 'translating') return { kind: 'wait' }
  if (entry.request?.fileId === disk.fileId) return judgeAsked(entry.request, disk, now)
  if (disk.en !== 'none') return { kind: 'ask', request: disk.canSendFile ? 'file' : 'extract' }
  return disk.isRead ? { kind: 'without_english', reason: 'O arquivo baixado não tem legenda em inglês' } : { kind: 'wait' }
}

/** A failed or cancelled translation is solved by hand, on the Traduções screen. */
function judgeAsked(request: NonNullable<TranslatedEpisode['request']>, disk: EpisodeOnDisk, now: Date): TranslatedEpisodeVerdict {
  if (request.kind === 'file' || disk.lastRequestId > request.lastRequestId) return { kind: 'wait' }
  // Lingarr extracts but creates no request for an episode that had a translation completed before.
  if (disk.canSendFile) return { kind: 'ask', request: 'file' }
  const isLate = now.getTime() - Date.parse(request.at) > EXTRACTION_TIMEOUT_MS
  return isLate && disk.en !== 'external' ? { kind: 'without_english', reason: 'O Lingarr não conseguiu extrair a legenda em inglês' } : { kind: 'wait' }
}
