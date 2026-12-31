import type { ReleaseSummary } from '../sonarr/releases.js'

/** What identifies the release that was downloaded, as the grab recorded it. */
export interface GrabbedRelease {
  title: string
  guid: string | null
  infoHash: string | null
}

/**
 * Every refusal that ends when the file leaves the disk: UpgradeDiskSpecification and UpgradeAllowedSpecification,
 * read in Sonarr v4.0.20.3014. The API only gives the text, so another wording counts as any other refusal.
 */
const FILE_ON_DISK_REFUSALS = ['Existing file on disk ', 'Existing file meets cutoff: ', 'Existing file and the Quality profile does not allow upgrades']
/** anime-rss adds the mark to the title it sends, so it is not part of the release's name. */
const LANGUAGE_MARKS = /\[(legenda (pt-br|en)|dublado pt-br)\]/g

const comparableTitle = (title: string) => title.toLowerCase().replace(LANGUAGE_MARKS, '').replace(/\s+/g, ' ').trim()

/** The same torrent can come from another indexer with another guid, so any match is enough. */
function isSameRelease(release: ReleaseSummary, grab: GrabbedRelease): boolean {
  if (grab.guid !== null && release.guid === grab.guid) return true
  if (grab.infoHash !== null && release.infoHash?.toLowerCase() === grab.infoHash.toLowerCase()) return true
  return comparableTitle(release.title) === comparableTitle(grab.title)
}

const isAboutFileOnDisk = (reason: string) => FILE_ON_DISK_REFUSALS.some((refusal) => reason.startsWith(refusal))

/** What Sonarr would download once the file is gone. A refusal without a reason explains nothing, so it does not count. */
const canReplace = ({ approved, rejections }: ReleaseSummary) => approved || (rejections.length > 0 && rejections.every(isAboutFileOnDisk))

/**
 * Whether the search found something to replace the downloaded release with.
 * @example hasOtherRelease(await sonarr.listReleases({ episodeId: 30 }), grab) // true
 */
export function hasOtherRelease(releases: ReleaseSummary[], grab: GrabbedRelease): boolean {
  return releases.some((release) => !isSameRelease(release, grab) && canReplace(release))
}
