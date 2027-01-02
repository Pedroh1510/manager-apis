import { InvalidInputError, invalidBody, isPositiveInteger } from '../sonarr/sonarrInput.js'
import { ENTRY_ID } from './animesFhdCatalog.js'

const MAX_SEARCH_LENGTH = 100

/** @example parseSearchText(' duke of death ') // 'duke of death' */
export function parseSearchText(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text !== '' && text.length <= MAX_SEARCH_LENGTH) return text
  throw new InvalidInputError(`busca inválida: esperado q com 1 a ${MAX_SEARCH_LENGTH} caracteres`)
}

/** The id goes into an address of the site, so only the known shape passes. @example parseEntryId('afhd:157') // 'afhd:157' */
export function parseEntryId(raw: unknown): string {
  if (typeof raw === 'string' && ENTRY_ID.test(raw)) return raw
  throw new InvalidInputError('entryId inválido: esperado afhd:<número>')
}

export type DownloadRequest = { episodeId: number } | { allMissing: true }

/** @example parseDownloadBody({ allMissing: true }) // { allMissing: true } */
export function parseDownloadBody(body: unknown): DownloadRequest {
  const { episodeId, allMissing } = (body ?? {}) as { episodeId?: unknown; allMissing?: unknown }
  if (isPositiveInteger(episodeId) && allMissing === undefined) return { episodeId }
  if (allMissing === true && episodeId === undefined) return { allMissing }
  throw invalidBody('esperado { episodeId: inteiro positivo } ou { allMissing: true }', body)
}
