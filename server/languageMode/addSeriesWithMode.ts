import { SonarrGatewayError, SonarrNotFoundError } from '../sonarr/sonarrGateway.js'
import type { AddSeriesInput } from '../sonarr/seriesLookup.js'
import { findProfileOf, type LanguageMode, type Resolution } from './languageMode.js'
import { LanguageModeHalfSavedError, changeLanguageMode, type LanguageModeDeps } from './seriesLanguageMode.js'

/** `POST /api/sonarr/series` body: the admin picks what the profile means, never the profile. */
export interface AddSeriesChoices extends Omit<AddSeriesInput, 'qualityProfileId'> {
  resolution: Resolution
  languageMode: LanguageMode
}

export interface AddedSeries {
  id: number
  /** Why the series, already added, is not marked for translation. */
  warning: string | null
}

/**
 * Adds the series with the profile of its resolution and mode; the translated mode also marks it in Lingarr.
 * @example await addSeriesWithMode(deps, { tvdbId: 424536, resolution: 'hd', languageMode: 'translated', ...others }) // { id: 7, warning: null }
 */
export async function addSeriesWithMode(deps: LanguageModeDeps, choices: AddSeriesChoices): Promise<AddedSeries> {
  const { resolution, languageMode, ...input } = choices
  const { qualityProfiles } = await deps.sonarr.readAddOptions()
  const profile = findProfileOf({ resolution, mode: languageMode }, qualityProfiles)
  const id = await deps.sonarr.addSeries({ ...input, qualityProfileId: profile.id })
  return { id, warning: languageMode === 'translated' ? await markNewSeries(deps, id) : null }
}

/** The series is in Sonarr by now, so a failure here is a warning and never a failed add. */
async function markNewSeries(deps: LanguageModeDeps, seriesId: number): Promise<string | null> {
  try {
    return (await changeLanguageMode(deps, seriesId, 'translated')).warning
  } catch (error: unknown) {
    const reason = failureReason(error)
    if (reason === null) throw error
    deps.logger.error('new series not marked for translation', { seriesId, reason })
    return reason
  }
}

function failureReason(error: unknown): string | null {
  if (error instanceof LanguageModeHalfSavedError) return error.reason
  if (error instanceof SonarrGatewayError || error instanceof SonarrNotFoundError) return error.message
  return null
}
