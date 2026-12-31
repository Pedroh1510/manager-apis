import type { TranslationRequest, TranslationStatus } from '../lingarr/translationRequests.js'

interface QueueItem {
  id: number
  title: string
  /** Sonarr id; null when the episode is no longer in Lingarr. */
  seriesId: number | null
}

export interface TranslationQueue {
  /** Next in line first. */
  queued: (QueueItem & { createdAt: string })[]
  /** `translatedLines` is null when Lingarr could not tell. */
  translating: (QueueItem & { startedAt: string; translatedLines: number | null })[]
  failed: (QueueItem & { failedAt: string; reason: string | null })[]
  /** Newest first, at most MAX_COMPLETED_ITEMS of `completedTotal`. */
  completed: (QueueItem & { completedAt: string })[]
  completedTotal: number
  completedLastWeek: number
}

export interface SeriesTranslationState {
  seriesId: number
  state: 'translating' | 'translated'
}

type SeriesByEpisode = ReadonlyMap<number, number>

export const MAX_COMPLETED_ITEMS = 100
const WEEK_MS = 7 * 24 * 60 * 60 * 1000

const newestFirst = (requests: TranslationRequest[]) => [...requests].sort((a, b) => b.id - a.id)
/** Any status change touches updatedAt, so it is when a finished request ended. */
const endedAt = ({ completedAt, updatedAt }: TranslationRequest) => completedAt ?? updatedAt
const isActive = ({ status }: TranslationRequest) => status === 'queued' || status === 'translating'

/**
 * The failures that still need attention. Retrying makes Lingarr create a new request and keep the failed one forever,
 * so a failure counts only while no newer request exists for the same episode and target language.
 * @example currentFailures([failed, laterCompleted]) // []
 */
export function currentFailures(requests: TranslationRequest[]): TranslationRequest[] {
  const targetOf = ({ episodeId, title, targetLanguage }: TranslationRequest) => JSON.stringify([episodeId ?? title, targetLanguage])
  const newestIds = new Map<string, number>()
  for (const request of requests) newestIds.set(targetOf(request), Math.max(request.id, newestIds.get(targetOf(request)) ?? 0))
  return requests.filter((request) => request.status === 'failed' && newestIds.get(targetOf(request)) === request.id)
}

/**
 * Lingarr's requests the way the Traduções screen shows them; cancelled ones appear nowhere.
 * @example buildTranslationQueue(requests, seriesIds, translatedLines, new Date()).queued.length
 */
export function buildTranslationQueue(requests: TranslationRequest[], seriesIds: SeriesByEpisode, translatedLines: ReadonlyMap<number, number>, now: Date): TranslationQueue {
  const toItem = ({ id, title, episodeId }: TranslationRequest): QueueItem => ({ id, title, seriesId: seriesIdOf(episodeId, seriesIds) })
  const withStatus = (status: TranslationStatus) => requests.filter((request) => request.status === status)
  const completed = withStatus('completed').sort((a, b) => Date.parse(endedAt(b)) - Date.parse(endedAt(a)) || b.id - a.id)
  const weekStart = now.getTime() - WEEK_MS
  return {
    queued: newestFirst(withStatus('queued')).reverse().map((request) => ({ ...toItem(request), createdAt: request.createdAt })),
    translating: newestFirst(withStatus('translating')).reverse().map((request) => ({ ...toItem(request), startedAt: request.updatedAt, translatedLines: translatedLines.get(request.id) ?? null })),
    failed: newestFirst(currentFailures(requests)).map((request) => ({ ...toItem(request), failedAt: endedAt(request), reason: request.errorMessage })),
    completed: completed.slice(0, MAX_COMPLETED_ITEMS).map((request) => ({ ...toItem(request), completedAt: endedAt(request) })),
    completedTotal: completed.length,
    completedLastWeek: completed.filter((request) => Date.parse(endedAt(request)) >= weekStart).length,
  }
}

/**
 * The badge of each series in the translated language mode; a series with nothing to say is left out.
 * @example seriesTranslationStates(requests, seriesIds, new Set([1])) // [{ seriesId: 1, state: 'translating' }]
 */
export function seriesTranslationStates(requests: TranslationRequest[], seriesIds: SeriesByEpisode, translatedModeIds: ReadonlySet<number>): SeriesTranslationState[] {
  return [...translatedModeIds].flatMap((seriesId): SeriesTranslationState[] => {
    const own = newestFirst(requests.filter(({ episodeId }) => seriesIdOf(episodeId, seriesIds) === seriesId))
    if (own.some(isActive)) return [{ seriesId, state: 'translating' }]
    return own[0]?.status === 'completed' ? [{ seriesId, state: 'translated' }] : []
  })
}

function seriesIdOf(episodeId: number | null, seriesIds: SeriesByEpisode): number | null {
  return episodeId === null ? null : (seriesIds.get(episodeId) ?? null)
}
