import type { LingarrGateway, SeriesRef } from '../lingarr/lingarrGateway.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { profileNameIn } from './seriesLanguageMode.js'
import { isTranslatedMode } from './translatedSeries.js'

export interface MarkDeps {
  sonarr: SonarrGateway
  lingarr: LingarrGateway
}

/** `not_needed`: already marked, out of the translated mode, or no longer wanted. */
export type MarkOutcome = 'marked' | 'not_needed'

/**
 * Marks a series that was never marked. Rejects with the Sonarr or Lingarr error, LingarrShowNotFoundError included.
 * `isWanted` is asked right before the write, since the user may act while Lingarr answers.
 * @example await markNewSeries({ sonarr, lingarr }, 217, async () => true) // 'marked'
 */
export async function markNewSeries({ sonarr, lingarr }: MarkDeps, seriesId: number, isWanted: () => Promise<boolean>): Promise<MarkOutcome> {
  const series = await readTranslatedSeries(sonarr, seriesId)
  if (!series || (await lingarr.isTranslated(series))) return 'not_needed'
  if (!(await isWanted()) || !(await readTranslatedSeries(sonarr, seriesId))) return 'not_needed'
  await lingarr.setTranslated(series, true)
  return 'marked'
}

/** null when the series is not in the translated mode. */
async function readTranslatedSeries(sonarr: SonarrGateway, seriesId: number): Promise<SeriesRef | null> {
  const profile = await sonarr.readSeriesProfile(seriesId)
  return isTranslatedMode(profileNameIn(profile)) ? { sonarrId: seriesId, title: profile.title } : null
}
