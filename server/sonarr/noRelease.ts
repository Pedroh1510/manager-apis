import type { RawMissingEpisode } from './missingEpisodes.js'

/**
 * "Sem lançamento" (see the glossary): Sonarr keeps when it searched but not what it found, so an aired episode that was
 * searched and is still neither here nor in the queue had nothing its language mode and quality accept. Any queue record
 * counts, even a failed one: something was found.
 * @example isWithoutRelease(episode, new Set(queuedEpisodeIds), new Date())
 */
export function isWithoutRelease(episode: RawMissingEpisode, queuedIds: ReadonlySet<number>, now: Date): boolean {
  const { id, hasFile = false, monitored = false, airDateUtc, lastSearchTime } = episode
  const hasAired = airDateUtc !== undefined && new Date(airDateUtc) <= now
  return !hasFile && monitored && hasAired && Boolean(lastSearchTime) && !queuedIds.has(id)
}
