import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { ProfileWithoutModeError, languageModeOf } from './languageMode.js'

/**
 * Sonarr ids of the series in the "Legenda EN + tradução" mode.
 * @example (await listTranslatedModeSeries(sonarr)).has(217)
 */
export async function listTranslatedModeSeries(sonarr: SonarrGateway): Promise<Set<number>> {
  const profiles = await sonarr.listSeriesProfiles()
  return new Set(profiles.filter(({ profileName }) => isTranslatedMode(profileName)).map(({ seriesId }) => seriesId))
}

/**
 * Whether a profile is one of the "Legenda EN + tradução"; profiles outside the modes are not.
 * @example isTranslatedMode('HD · EN + tradução') // true
 */
export function isTranslatedMode(profileName: string): boolean {
  try {
    return languageModeOf(profileName) === 'translated'
  } catch (error: unknown) {
    if (error instanceof ProfileWithoutModeError) return false
    throw error
  }
}
