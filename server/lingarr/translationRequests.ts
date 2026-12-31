export type TranslationStatus = 'queued' | 'translating' | 'completed' | 'failed' | 'cancelled'

/** One subtitle Lingarr translated, is translating or will translate. */
export interface TranslationRequest {
  id: number
  /** Lingarr's own episode id, not Sonarr's; null for a movie. */
  episodeId: number | null
  /** `Show - S01E02 - Episode`, as Lingarr formats it. */
  title: string
  targetLanguage: string
  status: TranslationStatus
  createdAt: string
  /** Last status change, so it is the start of a request that is translating. */
  updatedAt: string
  completedAt: string | null
  errorMessage: string | null
}

/** The fields of a Lingarr `TranslationRequest` this server reads; Lingarr omits the null ones. */
export interface RawTranslationRequest {
  id: number
  mediaId?: number
  mediaType: string
  title: string
  sourceLanguage: string
  targetLanguage: string
  status: string
  createdAt: string
  updatedAt: string
  completedAt?: string
  errorMessage?: string
}

export const REQUEST_PAGE_SIZE = 200
/** The history is never trimmed, so only the newest 2000 requests are read. */
export const MAX_REQUEST_PAGES = 10

const STATUSES: Record<string, TranslationStatus> = {
  Pending: 'queued',
  InProgress: 'translating',
  Completed: 'completed',
  Failed: 'failed',
  // Lingarr stopped in the middle of it, e.g. on a restart.
  Interrupted: 'failed',
  Cancelled: 'cancelled',
}

/** Lingarr has no request with that id (404). */
export class TranslationNotFoundError extends Error {
  constructor(id: number) {
    super(`tradução ${id} não encontrada no Lingarr`)
  }
}

/** The request moved on since the screen was drawn, so the action no longer applies (409). */
export class TranslationStateError extends Error {
  constructor(title: string, action: string) {
    super(`${title} não pode mais ser ${action}: o estado da tradução mudou`)
  }
}

/** undefined for a status this server does not know. @example toTranslationStatus('Pending') // 'queued' */
export function toTranslationStatus(raw: string): TranslationStatus | undefined {
  return STATUSES[raw]
}

/** @example toTranslationRequest(raw, 'queued').episodeId // 70 */
export function toTranslationRequest(raw: RawTranslationRequest, status: TranslationStatus): TranslationRequest {
  const { id, title, targetLanguage, createdAt, updatedAt } = raw
  return {
    id,
    episodeId: raw.mediaType === 'Episode' ? (raw.mediaId ?? null) : null,
    title,
    targetLanguage,
    status,
    createdAt,
    updatedAt,
    completedAt: raw.completedAt ?? null,
    errorMessage: raw.errorMessage ?? null,
  }
}

/** Lingarr acts on the id alone, but refuses a body without the other members. */
export function toActionBody({ id, title, sourceLanguage, targetLanguage, mediaType, status }: RawTranslationRequest): object {
  return { id, title, sourceLanguage, targetLanguage, mediaType, status }
}
