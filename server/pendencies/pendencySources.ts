import { basename } from 'node:path'
import type { TranslationRequest } from '../lingarr/translationRequests.js'
import type { BlockedChapter } from '../mangas/blockedChaptersGateway.js'
import type { HandledImport } from '../nothingToTranslate/handledImports.js'
import type { RawTorrent } from '../qbittorrent/summarizeTorrents.js'
import type { TdarrErrorFile } from '../tdarr/tdarrStats.js'
import type { TranslatedEpisode } from '../translatedEpisodes/translatedEpisodes.js'
import { currentFailures } from '../translations/translationQueue.js'

export const PENDENCY_TYPES = ['nothing_to_translate', 'failed_translation', 'stalled_torrent', 'transcode_error', 'blocked_chapter'] as const
export type PendencyType = (typeof PENDENCY_TYPES)[number]

/** Something that asks for an action of the user on another screen. */
export interface Pendency {
  /** Type, id and current version: it changes with the item, so an ignored one comes back. */
  key: string
  title: string
  detail: string | null
  /** ISO date; null when the service never recorded one. */
  date: string | null
  /** The screen where it is solved. */
  href: string
  /** The episode that needs another release; only in "Sem legenda para traduzir". */
  releaseSearch?: { seriesId: number; episodeId: number }
}

const DAY_MS = 24 * 60 * 60 * 1000
export const STALLED_AFTER_MS = DAY_MS
export const BLOCKED_WINDOW_MS = 7 * DAY_MS
/** After this long the check of imported files stops trying to finish a replacement. */
const HALF_DONE_GIVEN_UP_MS = DAY_MS

const WAITING_METADATA = 'metaDL'
const STALLED_STATES = ['stalledDL', WAITING_METADATA]

const keyOf = (type: PendencyType, id: string | number, version: string | number | null) => JSON.stringify([type, id, version])
const ageOf = (iso: string, now: Date) => now.getTime() - Date.parse(iso)

/**
 * Kept files that still have no English subtitle (`withoutEnglish` has their ids) and replacements the server gave up on.
 * @example nothingToTranslatePendencies(await handledImports.read(), new Set([900]), new Date())
 */
export function nothingToTranslatePendencies(entries: HandledImport[], withoutEnglish: ReadonlySet<number>, now: Date): Pendency[] {
  const isPending = ({ action, fileId, checkedAt }: HandledImport) =>
    action === 'kept' ? withoutEnglish.has(fileId) : action === 'half_done' && ageOf(checkedAt, now) > HALF_DONE_GIVEN_UP_MS
  return entries.filter(isPending).map(({ episodeIds, fileId, title, reason, checkedAt, seriesId }) => ({
    key: keyOf('nothing_to_translate', episodeIds.join(','), fileId), title, detail: reason, date: checkedAt, href: `/sonarr/${seriesId}`,
    releaseSearch: { seriesId, episodeId: episodeIds[0] },
  }))
}

/**
 * "Episódios com tradução" whose file has no English subtitle. Same key as a kept file, so both never show together.
 * @example translatedEpisodePendencies(await translatedEpisodes.list())
 */
export function translatedEpisodePendencies(entries: TranslatedEpisode[]): Pendency[] {
  return entries.flatMap(({ seriesId, episodeId, title, withoutEnglish }) => withoutEnglish ? [{
    key: keyOf('nothing_to_translate', String(episodeId), withoutEnglish.fileId), title, detail: withoutEnglish.reason, date: withoutEnglish.since,
    href: `/sonarr/${seriesId}`, releaseSearch: { seriesId, episodeId },
  }] : [])
}

/**
 * The same failures the Traduções screen lists: only the newest request of each episode and language.
 * @example failedTranslationPendencies(await lingarr.listTranslations())
 */
export function failedTranslationPendencies(requests: TranslationRequest[]): Pendency[] {
  return currentFailures(requests)
    .sort((a, b) => b.id - a.id)
    .map(({ id, episodeId, title, targetLanguage, errorMessage, completedAt, updatedAt }) => ({
      key: keyOf('failed_translation', `${episodeId ?? title}:${targetLanguage}`, id), title, detail: errorMessage, date: completedAt ?? updatedAt, href: '/sonarr/traducoes?aba=falhas',
    }))
}

/**
 * Downloads without a seed, or still without metadata, for more than 24h. The version is the progress, because
 * qBittorrent's `last_activity` may move by a second between two reads.
 * @example stalledTorrentPendencies(await qbittorrent.listTorrents(), new Date())
 */
export function stalledTorrentPendencies(torrents: RawTorrent[], now: Date): Pendency[] {
  return torrents
    .filter(({ state }) => STALLED_STATES.includes(state))
    .map((torrent) => ({ ...torrent, stalledSinceMs: Math.max(torrent.last_activity, torrent.added_on) * 1000 }))
    .filter(({ stalledSinceMs }) => now.getTime() - stalledSinceMs > STALLED_AFTER_MS)
    .map(({ hash, name, state, progress, stalledSinceMs }) => ({
      key: keyOf('stalled_torrent', hash, progress),
      title: name,
      detail: state === WAITING_METADATA ? 'Sem metadados' : `${Math.floor(progress * 100)}% baixado`,
      date: new Date(stalledSinceMs).toISOString(),
      href: '/torrents',
    }))
}

/** @example transcodeErrorPendencies(await tdarr.listTranscodeErrors()) */
export function transcodeErrorPendencies(files: TdarrErrorFile[]): Pendency[] {
  return files.map(({ file, library, date }) => ({ key: keyOf('transcode_error', file, date), title: basename(file), detail: library, date, href: '/tdarr' }))
}

/**
 * Chapters blocked in the last 7 days, newest first; a block never ends, so the older ones are not news.
 * @example blockedChapterPendencies(await mangas.listBlocked(), new Date())
 */
export function blockedChapterPendencies(chapters: BlockedChapter[], now: Date): Pendency[] {
  return chapters
    .filter(({ createdAt }) => ageOf(createdAt, now) <= BLOCKED_WINDOW_MS)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map(({ idBlockedChapter, idMangaConnector, idChapterPlugin, idPlugin, idManga, mangaTitle, volume, reason, createdAt }) => ({
      key: keyOf('blocked_chapter', `${idMangaConnector}:${idChapterPlugin}`, idBlockedChapter),
      title: `${mangaTitle} - Capítulo ${Number(volume)}`,
      detail: reason ? `${idPlugin}: ${reason}` : idPlugin,
      date: createdAt,
      href: `/mangas/${idManga}`,
    }))
}
