import { LingarrShowNotFoundError } from '../lingarr/lingarrGateway.js'
import type { JsonLogger } from '../logger.js'
import { SonarrNotFoundError } from '../sonarr/sonarrGateway.js'
import { markNewSeries, type MarkDeps } from './markNewSeries.js'
import type { PendingMarks } from './pendingMarks.js'

export interface PendingMarkRoundDeps extends MarkDeps {
  pending: PendingMarks
  logger: JsonLogger
}

/**
 * Tries again the marks that failed when the series were added; what cannot be marked yet stays for the next round. Never rejects.
 * @example await markPendingSeries({ sonarr, lingarr, pending, logger })
 */
export async function markPendingSeries(deps: PendingMarkRoundDeps): Promise<void> {
  try {
    let isAnyMissing = false
    for (const seriesId of await deps.pending.list()) {
      if ((await settle(deps, seriesId)) === 'missing_in_lingarr') isAnyMissing = true
    }
    // Lingarr copies the whole library at once, so one request serves every missing series of the next round.
    if (isAnyMissing) await deps.lingarr.syncShows()
  } catch (error: unknown) {
    deps.logger.error('pending translation marks failed', { reason: reasonOf(error) })
  }
}

async function settle(deps: PendingMarkRoundDeps, seriesId: number): Promise<'done' | 'missing_in_lingarr' | 'failed'> {
  try {
    const outcome = await markOrForget(deps, seriesId)
    await deps.pending.remove(seriesId)
    deps.logger.info(outcome === 'marked' ? 'pending series marked for translation' : 'pending series mark dropped', { seriesId })
    return 'done'
  } catch (error: unknown) {
    deps.logger.error('pending series not marked for translation', { seriesId, reason: reasonOf(error) })
    return error instanceof LingarrShowNotFoundError ? 'missing_in_lingarr' : 'failed'
  }
}

async function markOrForget(deps: PendingMarkRoundDeps, seriesId: number) {
  try {
    return await markNewSeries(deps, seriesId, async () => (await deps.pending.list()).includes(seriesId))
  } catch (error: unknown) {
    if (error instanceof SonarrNotFoundError) return 'not_needed'
    throw error
  }
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
