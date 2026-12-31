import { setTimeout as wait } from 'node:timers/promises'
import { LingarrGatewayError, LingarrShowNotFoundError, type LingarrGateway } from '../lingarr/lingarrGateway.js'
import { SonarrGatewayError, SonarrNotFoundError } from '../sonarr/sonarrGateway.js'
import type { AddSeriesInput } from '../sonarr/seriesLookup.js'
import { findProfileOf, type LanguageMode, type Resolution } from './languageMode.js'
import { markNewSeries } from './markNewSeries.js'
import { forgetPendingMark, type PendingMarks } from './pendingMarks.js'
import { LINGARR_OFF, type LanguageModeDeps } from './seriesLanguageMode.js'

/** `POST /api/sonarr/series` body: the admin picks what the profile means, never the profile. */
export interface AddSeriesChoices extends Omit<AddSeriesInput, 'qualityProfileId'> {
  resolution: Resolution
  languageMode: LanguageMode
}

export interface AddSeriesDeps extends LanguageModeDeps {
  /** null when no round runs in this server, so nothing would ever retry. */
  pendingMarks: PendingMarks | null
  /** Waits between the tries within the request. */
  markRetryDelaysMs?: readonly number[]
}

export interface AddedSeries {
  id: number
  /** Why the series, already added, is not marked for translation. */
  warning: string | null
  /** The server keeps trying to mark it by itself. */
  willRetry: boolean
}

/** Lingarr only queues the copy of the library. The person is waiting for the answer, so 10s at most; the round does the rest. */
export const MARK_RETRY_DELAYS_MS: readonly number[] = [2000, 3000, 5000]

type MarkResult = Omit<AddedSeries, 'id'>
type MarkingDeps = AddSeriesDeps & { lingarr: LingarrGateway }

const DONE: MarkResult = { warning: null, willRetry: false }

/**
 * Adds the series with the profile of its resolution and mode; the translated mode also marks it in Lingarr.
 * @example await addSeriesWithMode(deps, { tvdbId: 424536, resolution: 'hd', languageMode: 'translated', ...others }) // { id: 7, warning: null, willRetry: false }
 */
export async function addSeriesWithMode(deps: AddSeriesDeps, choices: AddSeriesChoices): Promise<AddedSeries> {
  const { resolution, languageMode, ...input } = choices
  const { qualityProfiles } = await deps.sonarr.readAddOptions()
  const profile = findProfileOf({ resolution, mode: languageMode }, qualityProfiles)
  const id = await deps.sonarr.addSeries({ ...input, qualityProfileId: profile.id })
  if (languageMode !== 'translated') return { id, ...DONE }
  const { lingarr } = deps
  return { id, ...(lingarr ? await markAdded({ ...deps, lingarr }, id) : { warning: LINGARR_OFF, willRetry: false }) }
}

/** The series is in Sonarr by now, so a failure here is a warning and never a failed add. */
async function markAdded(deps: MarkingDeps, seriesId: number): Promise<MarkResult> {
  const firstFailure = await tryToMark(deps, seriesId, async () => true)
  if (!firstFailure) return DONE
  // Recorded before the retries, so a restart in the middle of them does not forget the series.
  const isRecorded = !(firstFailure instanceof SonarrNotFoundError) && (await record(deps, seriesId))
  const failure = firstFailure instanceof LingarrShowNotFoundError ? await syncAndRetry(deps, seriesId, isRecorded, firstFailure) : firstFailure
  if (!failure) {
    // Left behind, the round finds the series marked and drops it.
    if (isRecorded) await forgetPendingMark(deps.pendingMarks, seriesId, deps.logger)
    return DONE
  }
  deps.logger.error('new series not marked for translation', { seriesId, reason: failure.message, willRetry: isRecorded })
  return { warning: failure.message, willRetry: isRecorded }
}

/** Lingarr copies Sonarr's series twice a day, so a new one has to be asked for. Resolves to the last failure, null once marked. */
async function syncAndRetry(deps: MarkingDeps, seriesId: number, isRecorded: boolean, firstFailure: Error): Promise<Error | null> {
  const { lingarr, pendingMarks, markRetryDelaysMs = MARK_RETRY_DELAYS_MS } = deps
  // Out of the record means that the user, or the round, has already dealt with it.
  const isWanted = async () => !isRecorded || !pendingMarks || (await pendingMarks.list()).includes(seriesId)
  const syncFailure = await failureOf(() => lingarr.syncShows())
  if (syncFailure) return syncFailure
  let failure: Error | null = firstFailure
  for (const delayMs of markRetryDelaysMs) {
    await wait(delayMs)
    failure = await tryToMark(deps, seriesId, isWanted)
    if (!(failure instanceof LingarrShowNotFoundError)) return failure
  }
  return failure
}

const tryToMark = (deps: MarkingDeps, seriesId: number, isWanted: () => Promise<boolean>) =>
  failureOf(() => markNewSeries(deps, seriesId, isWanted))

/** The Sonarr or Lingarr failure, null on success; anything else is a bug and goes on. */
async function failureOf(action: () => Promise<unknown>): Promise<Error | null> {
  try {
    await action()
    return null
  } catch (error: unknown) {
    const isExpected = [LingarrGatewayError, LingarrShowNotFoundError, SonarrGatewayError, SonarrNotFoundError].some((type) => error instanceof type)
    if (isExpected) return error as Error
    throw error
  }
}

/** Whether the round will try again. */
async function record({ pendingMarks, logger }: AddSeriesDeps, seriesId: number): Promise<boolean> {
  if (!pendingMarks) return false
  try {
    await pendingMarks.add(seriesId)
    return true
  } catch (error: unknown) {
    logger.error('pending translation mark not recorded', { seriesId, reason: error instanceof Error ? error.message : String(error) })
    return false
  }
}
