import type { ReleaseSummary } from '../sonarr/releases.js'

/** What identifies the release that was downloaded, as the grab recorded it. */
export interface GrabbedRelease {
  title: string
  guid: string | null
  infoHash: string | null
}

/** `blocked_by_file`: nothing approved, but some release is refused only because the episode already has a file. */
export type OtherRelease = 'approved' | 'blocked_by_file' | 'none'

/** Sonarr's UpgradeDiskSpecification, the refusals that end when the file leaves the disk. */
const FILE_ON_DISK_REFUSALS = ['Existing file on disk', 'Existing file meets cutoff']
/** anime-rss adds the mark to the title it sends, so it is not part of the release's name. */
const LANGUAGE_MARKS = /\[(legenda (pt-br|en)|dublado pt-br)\]/g

const comparableTitle = (title: string) => title.toLowerCase().replace(LANGUAGE_MARKS, '').replace(/\s+/g, ' ').trim()

/** The same torrent can come from another indexer with another guid, so any match is enough. */
function isSameRelease(release: ReleaseSummary, grab: GrabbedRelease): boolean {
  if (grab.guid !== null && release.guid === grab.guid) return true
  if (grab.infoHash !== null && release.infoHash?.toLowerCase() === grab.infoHash.toLowerCase()) return true
  return comparableTitle(release.title) === comparableTitle(grab.title)
}

/** The rule for replacing a file: only a release that Sonarr approves as things are, with the file on disk. */
const canReplace = (release: ReleaseSummary) => release.approved

const isBlockedByFile = ({ approved, rejections }: ReleaseSummary) =>
  !approved && rejections.length > 0 && rejections.every((reason) => FILE_ON_DISK_REFUSALS.some((refusal) => reason.startsWith(refusal)))

/**
 * Whether the search found something to replace the downloaded release with.
 * @example findOtherRelease(await sonarr.listReleases({ episodeId: 30 }), grab) // 'approved'
 */
export function findOtherRelease(releases: ReleaseSummary[], grab: GrabbedRelease): OtherRelease {
  const others = releases.filter((release) => !isSameRelease(release, grab))
  if (others.some(canReplace)) return 'approved'
  return others.some(isBlockedByFile) ? 'blocked_by_file' : 'none'
}
