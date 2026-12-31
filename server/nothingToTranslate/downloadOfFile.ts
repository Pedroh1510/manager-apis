import type { RawHistoryRecord } from './importedFilesGateway.js'
import type { GrabbedRelease } from './otherRelease.js'

/** Which download a file came from; only `found` can be marked as failed. */
export type DownloadOfFile = { kind: 'found'; grabId: number; release: GrabbedRelease } | { kind: 'unknown' | 'already_failed' | 'season_pack' }

interface FileOnDisk {
  id: number
  path: string
  episodeIds: number[]
}

const isImportOf = ({ id, path }: FileOnDisk) => ({ eventType, data }: RawHistoryRecord) =>
  eventType === 'downloadFolderImported' && (data.fileId === String(id) || data.importedPath === path)

/**
 * Follows file -> import -> grab in the series history. The newest grab is not enough: it may be another download on its way.
 * @example findDownloadOfFile(history, { id: 900, path: '/tv/Primal/S01E07.mkv', episodeIds: [30] }) // { kind: 'found', grabId: 10, release }
 */
export function findDownloadOfFile(history: RawHistoryRecord[], file: FileOnDisk): DownloadOfFile {
  const downloadId = history.find(isImportOf(file))?.downloadId
  if (!downloadId) return { kind: 'unknown' }
  const download = history.filter((record) => record.downloadId === downloadId)
  if (download.some(({ eventType }) => eventType === 'downloadFailed')) return { kind: 'already_failed' }
  const grabs = download.filter(({ eventType }) => eventType === 'grabbed')
  const [grab] = grabs
  if (!grab) return { kind: 'unknown' }
  // Marking a pack as failed would search again for every episode in it, also the ones with a subtitle.
  if (grabs.some(({ episodeId }) => !file.episodeIds.includes(episodeId))) return { kind: 'season_pack' }
  const { guid = null, torrentInfoHash } = grab.data
  return { kind: 'found', grabId: grab.id, release: { title: grab.sourceTitle, guid, infoHash: torrentInfoHash ?? downloadId } }
}
