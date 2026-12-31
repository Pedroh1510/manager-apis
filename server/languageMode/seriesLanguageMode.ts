import { LingarrGatewayError, LingarrShowNotFoundError, type LingarrGateway, type SeriesRef } from '../lingarr/lingarrGateway.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import type { SeriesProfile } from '../sonarr/seriesProfile.js'
import { ProfileWithoutModeError, findProfileFor, languageModeOf, type LanguageMode } from './languageMode.js'

export interface SeriesLanguageMode {
  /** null when the series sits in a profile outside the modes. */
  mode: LanguageMode | null
  /** Why the mode is unknown, or how Lingarr disagrees with it. */
  warning: string | null
  /** Saving the same mode again may clear the warning. */
  canRetry: boolean
}

export interface LanguageModeDeps {
  sonarr: SonarrGateway
  /** null when LINGARR_URL is absent. */
  lingarr: LingarrGateway | null
  logger: JsonLogger
}

/** Sonarr has the new profile but Lingarr still has the old mark (502). */
export class LanguageModeHalfSavedError extends Error {
  constructor(profileName: string, readonly reason: string) {
    super(`O perfil no Sonarr já mudou para "${profileName}", mas o Lingarr não foi atualizado: ${reason}`)
  }
}

export const LINGARR_OFF = 'Lingarr não configurado (LINGARR_URL ausente): a legenda em inglês não será traduzida'
const NOT_MARKED = 'A série ainda não está marcada para tradução no Lingarr'
const STILL_MARKED = 'A série continua marcada para tradução no Lingarr'

/**
 * The mode comes from the Sonarr profile; Lingarr only adds a warning when it disagrees or cannot answer.
 * @example (await readLanguageMode(deps, 1)).mode // 'translated'
 */
export async function readLanguageMode(deps: LanguageModeDeps, seriesId: number): Promise<SeriesLanguageMode> {
  const profile = await deps.sonarr.readSeriesProfile(seriesId)
  try {
    const mode = languageModeOf(profileNameIn(profile))
    return { mode, ...(await checkLingarr(deps, seriesId, profile.title, mode)) }
  } catch (error: unknown) {
    if (!(error instanceof ProfileWithoutModeError)) throw error
    return { mode: null, warning: error.message, canRetry: false }
  }
}

/**
 * Sonarr first, then the Lingarr mark; saving the current mode again only redoes the mark.
 * @example await changeLanguageMode(deps, 1, 'dubbed')
 */
export async function changeLanguageMode(deps: LanguageModeDeps, seriesId: number, mode: LanguageMode): Promise<SeriesLanguageMode> {
  const current = await deps.sonarr.readSeriesProfile(seriesId)
  const target = findProfileFor(mode, profileNameIn(current), current.profiles)
  if (target.id !== current.profileId) await deps.sonarr.setSeriesProfile(seriesId, target.id)
  try {
    await markInLingarr(deps.lingarr, { sonarrId: seriesId, title: current.title }, mode === 'translated')
  } catch (error: unknown) {
    if (!(error instanceof LingarrGatewayError || error instanceof LingarrShowNotFoundError)) throw error
    throw new LanguageModeHalfSavedError(target.name, error.message)
  }
  return readLanguageMode(deps, seriesId)
}

async function markInLingarr(lingarr: LingarrGateway | null, series: SeriesRef, isTranslated: boolean): Promise<void> {
  if (!lingarr) return
  try {
    await lingarr.setTranslated(series, isTranslated)
  } catch (error: unknown) {
    // A series Lingarr does not have is already unmarked.
    if (isTranslated || !(error instanceof LingarrShowNotFoundError)) throw error
  }
}

/** @example profileNameIn(await sonarr.readSeriesProfile(1)) // 'HD · Dublado' */
export function profileNameIn({ profileId, profiles }: SeriesProfile): string {
  return profiles.find(({ id }) => id === profileId)?.name ?? `id ${profileId}`
}

type LingarrCheck = Omit<SeriesLanguageMode, 'mode'>

const IN_SYNC: LingarrCheck = { warning: null, canRetry: false }

async function checkLingarr({ lingarr, logger }: LanguageModeDeps, sonarrId: number, title: string, mode: LanguageMode): Promise<LingarrCheck> {
  const shouldTranslate = mode === 'translated'
  if (!lingarr) return shouldTranslate ? { warning: LINGARR_OFF, canRetry: false } : IN_SYNC
  try {
    const isTranslated = await lingarr.isTranslated({ sonarrId, title })
    if (isTranslated === shouldTranslate) return IN_SYNC
    return { warning: shouldTranslate ? NOT_MARKED : STILL_MARKED, canRetry: true }
  } catch (error: unknown) {
    // A series Lingarr does not have is not marked there either.
    if (error instanceof LingarrShowNotFoundError) return shouldTranslate ? { warning: error.message, canRetry: true } : IN_SYNC
    if (!(error instanceof LingarrGatewayError)) throw error
    logger.error('lingarr request failed', { seriesId: sonarrId, reason: error.message })
    return { warning: error.message, canRetry: true }
  }
}
