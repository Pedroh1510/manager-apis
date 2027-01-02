import type { LingarrGateway } from '../lingarr/lingarrGateway.js'
import type { JsonLogger } from '../logger.js'
import type { BlockedChaptersGateway } from '../mangas/blockedChaptersGateway.js'
import type { HandledImports } from '../nothingToTranslate/handledImports.js'
import type { ImportedFilesGateway } from '../nothingToTranslate/importedFilesGateway.js'
import type { QbittorrentGateway } from '../qbittorrent/qbittorrentGateway.js'
import type { TdarrGateway } from '../tdarr/tdarrGateway.js'
import type { TranslatedEpisodes } from '../translatedEpisodes/translatedEpisodes.js'
import { findFilesWithoutEnglish } from './filesWithoutEnglish.js'
import type { IgnoredPendencies } from './ignoredPendencies.js'
import {
  PENDENCY_TYPES,
  blockedChapterPendencies,
  failedTranslationPendencies,
  nothingToTranslatePendencies,
  stalledTorrentPendencies,
  transcodeErrorPendencies,
  translatedEpisodePendencies,
  type Pendency,
  type PendencyType,
} from './pendencySources.js'

/** Each gateway is null when its env is absent. */
export interface PendencyDeps {
  handledImports: HandledImports
  importedFiles: ImportedFilesGateway | null
  /** null without Lingarr, without the series folder or when no round runs in this server. */
  translatedEpisodes: TranslatedEpisodes | null
  lingarr: LingarrGateway | null
  qbittorrent: QbittorrentGateway | null
  tdarr: TdarrGateway | null
  blockedChapters: BlockedChaptersGateway | null
  ignoredPendencies: IgnoredPendencies
  logger: JsonLogger
}

export interface PendencyGroup {
  type: PendencyType
  /** `unavailable`: the service is down or off, so what is pending there is unknown and does not count. */
  state: 'ok' | 'unavailable'
  /** Why it is unavailable, in pt-BR. */
  reason: string | null
  items: Pendency[]
  ignored: Pendency[]
}

export interface PendencyReport {
  /** One per type, always in the same order. */
  groups: PendencyGroup[]
  /** Every item that is not ignored. */
  count: number
}

/** The integration is off by choice, so it is not worth a log line. */
class NotConfiguredError extends Error {
  constructor(service: string, variable: string) {
    super(`${service} não configurado (${variable} ausente)`)
  }
}

function required<T>(gateway: T | null, service: string, variable: string): T {
  if (gateway === null) throw new NotConfiguredError(service, variable)
  return gateway
}

const SOURCES: Record<PendencyType, (deps: PendencyDeps, now: Date) => Promise<Pendency[]>> = {
  nothing_to_translate: async ({ handledImports, importedFiles, translatedEpisodes }, now) => {
    const files = required(importedFiles, 'Sonarr', 'SONARR_URL')
    const entries = await handledImports.read()
    const withoutEnglish = await findFilesWithoutEnglish(files, entries.filter(({ action }) => action === 'kept'))
    const kept = nothingToTranslatePendencies(entries, withoutEnglish, now)
    const keptKeys = new Set(kept.map(({ key }) => key))
    return [...kept, ...translatedEpisodePendencies((await translatedEpisodes?.list()) ?? []).filter(({ key }) => !keptKeys.has(key))]
  },
  failed_translation: async ({ lingarr }) => failedTranslationPendencies(await required(lingarr, 'Lingarr', 'LINGARR_URL').listTranslations()),
  stalled_torrent: async ({ qbittorrent }, now) => stalledTorrentPendencies(await required(qbittorrent, 'qBittorrent', 'QBITTORRENT_URL').listTorrents(), now),
  transcode_error: async ({ tdarr }) => transcodeErrorPendencies(await required(tdarr, 'Tdarr', 'TDARR_URL').listTranscodeErrors()),
  blocked_chapter: async ({ blockedChapters }, now) => blockedChapterPendencies(await required(blockedChapters, 'manager-mangas', 'VITE_MANGAS_API_URL').listBlocked(), now),
}

/**
 * Asks every service at the same time; one that fails only loses its own group.
 * @example (await readPendencies(deps, new Date())).count
 */
export async function readPendencies(deps: PendencyDeps, now: Date): Promise<PendencyReport> {
  const ignoredKeys = new Set(await deps.ignoredPendencies.read())
  const groups = await Promise.all(PENDENCY_TYPES.map((type) => readGroup(type, deps, ignoredKeys, now)))
  return { groups, count: groups.reduce((total, { items }) => total + items.length, 0) }
}

async function readGroup(type: PendencyType, deps: PendencyDeps, ignoredKeys: ReadonlySet<string>, now: Date): Promise<PendencyGroup> {
  try {
    // nosemgrep: unsafe-dynamic-method — `type` comes from the constant PENDENCY_TYPES, never from a request
    const found = await SOURCES[type](deps, now)
    return { type, state: 'ok', reason: null, items: found.filter(({ key }) => !ignoredKeys.has(key)), ignored: found.filter(({ key }) => ignoredKeys.has(key)) }
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error)
    if (!(error instanceof NotConfiguredError)) deps.logger.error('pendency source failed', { type, reason })
    return { type, state: 'unavailable', reason, items: [], ignored: [] }
  }
}
