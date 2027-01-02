import type { SeriesFile } from '../extractedSubtitles/seriesFilesGateway.js'
import type { TranslationRequest } from '../lingarr/translationRequests.js'
import { currentFailures } from '../translations/translationQueue.js'
import { externalSubtitlesOf, languageOfTrack } from './subtitleFile.js'

export type EnglishState = 'embedded' | 'external' | 'none'
export type PortugueseState = 'embedded' | 'external' | 'translating' | 'queued' | 'failed' | 'none'

/** "Legendas do episódio" of an episode that has a file. */
export interface EpisodeSubtitles {
  /** Sonarr's episode id */
  episodeId: number
  pt: PortugueseState
  en: EnglishState
  /** ISO 639 codes of the other languages, without repeats; `und` when a subtitle does not say. */
  others: string[]
  canTranslate: boolean
}

export interface SubtitleSummary {
  withPortuguese: number
  /** Episodes that have a file. */
  total: number
  /** Episodes with neither pt nor English; null outside the "Legenda EN + tradução" mode. */
  nothingToTranslate: number | null
}

/** What Lingarr knows about the episodes of a series. */
export interface SeriesTranslations {
  requests: TranslationRequest[]
  /** Sonarr episode id -> Lingarr episode id */
  episodeIds: ReadonlyMap<number, number>
}

export interface SubtitleSources {
  files: SeriesFile[]
  /** Every file in the folder of the series; null when it was not read. */
  paths: string[] | null
  /** null when Lingarr is off or did not answer. */
  translations: SeriesTranslations | null
  isTranslatedMode: boolean
}

const PORTUGUESE = 'pt'
const ENGLISH = 'en'
const MISSING_STATES: PortugueseState[] = ['failed', 'none']

/**
 * The subtitles of each episode, from the tracks of its file, the files beside it and the Lingarr requests.
 * @example buildEpisodeSubtitles({ files, paths, translations, isTranslatedMode: true })[0].pt // 'queued'
 */
export function buildEpisodeSubtitles({ files, paths, translations, isTranslatedMode }: SubtitleSources): EpisodeSubtitles[] {
  return files.flatMap((file) => {
    const embedded = (file.subtitles ?? []).map(languageOfTrack)
    const external = externalSubtitlesOf(file.path, paths ?? []).map(({ language }) => language)
    const pt = onDisk(PORTUGUESE, embedded, external) ?? translationState(file.episodeIds, translations)
    const en = onDisk(ENGLISH, embedded, external) ?? 'none'
    const others = [...new Set([...embedded, ...external])].filter((language) => language !== PORTUGUESE && language !== ENGLISH)
    // Without one of the sources a subtitle or a running translation may be missing from the picture.
    const isCertain = paths !== null && translations !== null
    const canTranslate = isTranslatedMode && isCertain && MISSING_STATES.includes(pt) && en !== 'none'
    return file.episodeIds.map((episodeId) => ({ episodeId, pt, en, others, canTranslate }))
  })
}

/** @example summarizeSubtitles(episodes, true) // { withPortuguese: 3, total: 12, nothingToTranslate: 1 } */
export function summarizeSubtitles(episodes: EpisodeSubtitles[], isTranslatedMode: boolean): SubtitleSummary {
  return {
    withPortuguese: episodes.filter(({ pt }) => pt === 'embedded' || pt === 'external').length,
    total: episodes.length,
    nothingToTranslate: isTranslatedMode ? episodes.filter(({ pt, en }) => MISSING_STATES.includes(pt) && en === 'none').length : null,
  }
}

function onDisk(language: string, embedded: string[], external: string[]): 'embedded' | 'external' | null {
  if (embedded.includes(language)) return 'embedded'
  return external.includes(language) ? 'external' : null
}

/**
 * The pt requests of a file. Those of all its episodes count, since a double episode has a single subtitle.
 * @example requestsOf([30, 31], translations).length // 1
 */
export function requestsOf(episodeIds: number[], translations: SeriesTranslations | null): TranslationRequest[] {
  if (!translations) return []
  const lingarrIds = episodeIds.map((id) => translations.episodeIds.get(id))
  return translations.requests.filter(({ episodeId, targetLanguage }) =>
    episodeId !== null && lingarrIds.includes(episodeId) && languageOfTrack(targetLanguage) === PORTUGUESE)
}

function translationState(episodeIds: number[], translations: SeriesTranslations | null): PortugueseState {
  const own = requestsOf(episodeIds, translations)
  if (own.some(({ status }) => status === 'translating')) return 'translating'
  if (own.some(({ status }) => status === 'queued')) return 'queued'
  return currentFailures(own).length > 0 ? 'failed' : 'none'
}
