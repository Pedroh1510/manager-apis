import type { RawQueueRecord } from './manualImport.js'

export type DownloadState = 'downloading' | 'queued' | 'importing'

/** An episode in Sonarr's download queue. */
export interface EpisodeDownload {
  episodeId: number
  state: DownloadState
  /** 0-100, whole */
  progress: number
}

/** Failed or finished: nothing is on its way, so the episode can be searched again. */
const GONE_STATES = ['imported', 'failedPending', 'failed', 'ignored']
/** `importBlocked` waits for a manual import, but its file is already here. */
const IMPORT_STATES = ['importPending', 'importing', 'importBlocked']
/** `warning` is a stalled torrent. */
const DOWNLOADING_STATUSES = ['downloading', 'warning']

/**
 * The only place that decides what a queue record means on the series page; null means "not downloading".
 * @example toDownloadState({ ...record, status: 'completed', trackedDownloadState: 'importPending' }) // 'importing'
 */
export function toDownloadState({ status = '', trackedDownloadState = '' }: RawQueueRecord): DownloadState | null {
  if (status === 'failed' || GONE_STATES.includes(trackedDownloadState)) return null
  if (status === 'completed' || IMPORT_STATES.includes(trackedDownloadState)) return 'importing'
  return DOWNLOADING_STATUSES.includes(status) ? 'downloading' : 'queued'
}

/** Rounded down, so 100% only shows when nothing is left. */
function progressOf({ size, sizeleft = size }: RawQueueRecord): number {
  return size > 0 ? Math.floor(((size - sizeleft) / size) * 100) : 0
}

const STAGE: Record<DownloadState, number> = { queued: 0, downloading: 1, importing: 2 }

const byAdvance = (a: EpisodeDownload, b: EpisodeDownload) => STAGE[a.state] - STAGE[b.state] || a.progress - b.progress

/**
 * One entry per episode; when it is queued twice, the most advanced download wins.
 * @example toEpisodeDownloads(queue) // [{ episodeId: 11, state: 'downloading', progress: 62 }]
 */
export function toEpisodeDownloads(records: RawQueueRecord[]): EpisodeDownload[] {
  const downloads = records.flatMap((record) => {
    const state = toDownloadState(record)
    return state && record.episodeId !== undefined ? [{ episodeId: record.episodeId, state, progress: progressOf(record) }] : []
  })
  // A Map keeps the last entry of each key.
  return [...new Map(downloads.sort(byAdvance).map((download) => [download.episodeId, download])).values()]
    .sort((a, b) => a.episodeId - b.episodeId)
}
