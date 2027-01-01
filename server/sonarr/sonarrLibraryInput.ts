import type { AddSeriesChoices } from '../languageMode/addSeriesWithMode.js'
import { LANGUAGE_MODES, RESOLUTIONS } from '../languageMode/languageMode.js'
import type { MissingOptions, MissingSort } from './missingEpisodes.js'
import { InvalidInputError, invalidBody, isPositiveInteger } from './sonarrInput.js'
import { MONITOR_OPTIONS, SERIES_TYPES } from './seriesLookup.js'

/** Sonarr's lookup answers 500 to an empty term, so it never gets one. @example parseLookupTerm(' wire ') // ' wire ' */
export function parseLookupTerm(raw: unknown): string {
  const term = typeof raw === 'string' ? raw : ''
  if (term.trim() !== '') return term
  throw new InvalidInputError(`termo de busca vazio: recebido "${term}"`)
}

/** Absent means the first page. @example parseMissingPage('2') // 2 */
export function parseMissingPage(raw: unknown): number {
  if (raw === undefined) return 1
  const page = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN
  if (isPositiveInteger(page)) return page
  throw new InvalidInputError(`página inválida: "${String(raw)}"`)
}

/** Absent or blank means no filter. @example parseMissingName(' inazuma ') // 'inazuma' */
function parseMissingName(raw: unknown): string {
  if (raw === undefined) return ''
  if (typeof raw === 'string') return raw.trim()
  throw new InvalidInputError(`nome inválido: esperado um só texto, recebido ${JSON.stringify(raw)}`)
}

const MISSING_SORTS: Record<string, MissingSort> = { 'busca-recente': 'searchedLast', 'busca-antiga': 'searchedFirst' }

function parseMissingSort(raw: unknown): MissingSort | undefined {
  if (raw === undefined) return undefined
  if (typeof raw === 'string' && Object.hasOwn(MISSING_SORTS, raw)) return MISSING_SORTS[raw]
  throw new InvalidInputError(`ordem inválida: esperado ${Object.keys(MISSING_SORTS).join('|')}, recebido ${JSON.stringify(raw)}`)
}

function parseOnlyWithoutRelease(raw: unknown): boolean {
  if (raw === undefined) return false
  if (raw === '1') return true
  throw new InvalidInputError(`filtro semLancamento inválido: esperado "1", recebido ${JSON.stringify(raw)}`)
}

/**
 * The filters and the sort of the missing screen; what was not asked stays out.
 * @example parseMissingOptions({ nome: 'inazuma', semLancamento: '1' }) // { seriesName: 'inazuma', onlyWithoutRelease: true }
 */
export function parseMissingOptions(query: Record<string, unknown>): MissingOptions {
  const seriesName = parseMissingName(query.nome)
  const sort = parseMissingSort(query.ordem)
  return {
    ...(seriesName && { seriesName }),
    ...(parseOnlyWithoutRelease(query.semLancamento) && { onlyWithoutRelease: true }),
    ...(sort && { sort }),
  }
}

const isOneOf = <T extends string>(options: readonly T[], value: unknown): value is T => options.includes(value as T)

const ADD_SHAPE = `esperado { tvdbId: inteiro positivo, resolution: ${RESOLUTIONS.join('|')}, languageMode: ${LANGUAGE_MODES.join('|')}, rootFolderPath: texto não vazio, seriesType: ${SERIES_TYPES.join('|')}, monitor: ${MONITOR_OPTIONS.join('|')}, searchForMissingEpisodes: boolean }`

/** @example parseAddSeriesBody({ tvdbId: 1, resolution: 'hd', languageMode: 'subtitled', rootFolderPath: '/tv', seriesType: 'anime', monitor: 'all', searchForMissingEpisodes: true }) */
export function parseAddSeriesBody(body: unknown): AddSeriesChoices {
  const input = (body ?? {}) as Partial<Record<keyof AddSeriesChoices, unknown>>
  const isValid = isPositiveInteger(input.tvdbId) && isOneOf(RESOLUTIONS, input.resolution) && isOneOf(LANGUAGE_MODES, input.languageMode)
    && typeof input.rootFolderPath === 'string' && input.rootFolderPath !== ''
    && isOneOf(SERIES_TYPES, input.seriesType) && isOneOf(MONITOR_OPTIONS, input.monitor)
    && typeof input.searchForMissingEpisodes === 'boolean'
  if (!isValid) throw invalidBody(ADD_SHAPE, body)
  const { tvdbId, resolution, languageMode, rootFolderPath, seriesType, monitor, searchForMissingEpisodes } = input as AddSeriesChoices
  return { tvdbId, resolution, languageMode, rootFolderPath, seriesType, monitor, searchForMissingEpisodes }
}

/** @example parseEpisodeIdsBody({ episodeIds: [60, 59] }) // [60, 59] */
export function parseEpisodeIdsBody(body: unknown): number[] {
  const episodeIds = (body as { episodeIds?: unknown } | undefined)?.episodeIds
  if (Array.isArray(episodeIds) && episodeIds.length > 0 && episodeIds.every(isPositiveInteger)) return episodeIds
  throw invalidBody('esperado { episodeIds: inteiros positivos (ao menos 1) }', body)
}
