export interface QbittorrentConfig {
  url: string
  username: string
  password: string
}

import { accessSync, constants, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'

export interface SonarrConfig {
  url: string
  apiKey: string
}

/** Tdarr's own auth is optional, so the key is too (decision Q8). */
export interface TdarrConfig {
  url: string
  apiKey: string | null
}

/** Lingarr runs without auth on the internal network, so there is no key. */
export interface LingarrConfig {
  url: string
}

/** The Ollama on the PC that Lingarr sends subtitles to; only its status is read here. */
export interface TranslatorConfig {
  url: string
}

/** manager-mangas, without auth; the same variable the build of the SPA uses. */
export interface MangasConfig {
  url: string
}

export interface ServerConfig {
  port: number
  /** null when QBITTORRENT_URL is absent: the integration is disabled, not broken. */
  qbittorrent: QbittorrentConfig | null
  /** null when SONARR_URL is absent. */
  sonarr: SonarrConfig | null
  /** null when SONARR_UPLOAD_DIR is absent: uploads are off, the queue import still works. */
  sonarrUpload: SonarrUploadConfig | null
  /**
   * The series folder, mounted at the same path as in Sonarr; null when SONARR_SERIES_DIR is absent, and then no extracted
   * subtitle is deleted. Each round checks it, so a missing mount does not stop the boot.
   */
  sonarrSeriesDir: string | null
  /** null when TDARR_URL is absent. */
  tdarr: TdarrConfig | null
  /** Never null: AniList is public, so ANILIST_URL only overrides the default (door 1). */
  anilist: AniListConfig
  /** Never null: the AniList → TheTVDB id list is public too. */
  animeList: AnimeListConfig
  /** null when LINGARR_URL is absent. */
  lingarr: LingarrConfig | null
  /** null when TRADUTOR_URL is absent. */
  translator: TranslatorConfig | null
  /** null when VITE_MANGAS_API_URL is absent. */
  mangas: MangasConfig | null
  nothingToTranslate: NothingToTranslateConfig
  /** null when ANIMESFHD_DOWNLOAD_DIR is absent. */
  animesFhd: AnimesFhdConfig | null
}

export interface AnimesFhdConfig {
  /** Its parent is a volume mounted at the same path as in Sonarr. Each download checks it, so a missing mount does not stop the boot. */
  downloadDir: string
  /** Only if AnimesFHD gives one; it must never reach a log or an answer. */
  accessToken: string | null
}

export interface NothingToTranslateConfig {
  /** Where the record of handled files stays between restarts. */
  dataDir: string
  /**
   * Only with SCHEDULED_ROUNDS=on, which the image sets: a dev server may point at the real Sonarr, and its own record
   * would repeat what was already done. NODE_ENV does not tell them apart: a production build can run anywhere.
   */
  isCheckOn: boolean
}

export interface AniListConfig {
  url: string
}

export interface AnimeListConfig {
  url: string
  /** Where the last good copy of the list stays between restarts. */
  dataDir: string
}

/** Fribb/anime-lists (ODbL). */
export const DEFAULT_ANIME_LIST_URL = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json'
const DEFAULT_DATA_DIR = join(tmpdir(), 'manager-apis')

export const DEFAULT_ANILIST_URL = 'https://graphql.anilist.co'

/** The folder both this server and Sonarr see at the same path (decision Q3). */
export interface SonarrUploadConfig {
  dir: string
}

export type ServerEnv = Record<string, string | undefined>

const DEFAULT_PORT = 3002
const MAX_PORT = 65535

/**
 * Reads the server env. Absent integration env disables it; malformed env throws, so the
 * container fails at boot instead of on the first request.
 * @example const config = parseServerConfig(process.env)
 */
export function parseServerConfig(env: ServerEnv): ServerConfig {
  const sonarr = parseSonarr(env)
  const nothingToTranslate = { dataDir: parseDataDir(env), isCheckOn: parseScheduledRounds(env.SCHEDULED_ROUNDS) && sonarr !== null }
  return { port: parsePort(env.PORT), qbittorrent: parseQbittorrent(env), sonarr, sonarrUpload: parseSonarrUpload(env, sonarr), sonarrSeriesDir: env.SONARR_SERIES_DIR || null, tdarr: parseTdarr(env), anilist: parseAniList(env), animeList: parseAnimeList(env), lingarr: parseLingarr(env), translator: parseTranslator(env), mangas: parseMangas(env), nothingToTranslate, animesFhd: parseAnimesFhd(env, sonarr) }
}

function parseScheduledRounds(raw: string | undefined): boolean {
  if (!raw) return false
  if (raw === 'on') return true
  throw new Error(`SCHEDULED_ROUNDS inválida: "${raw}", esperado on ou ausente`)
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PORT
  const port = Number(raw)
  if (Number.isInteger(port) && port >= 1 && port <= MAX_PORT) return port
  throw new Error(`PORT inválido: "${raw}", esperado inteiro 1-${MAX_PORT}`)
}

function parseQbittorrent(env: ServerEnv): QbittorrentConfig | null {
  const url = env.QBITTORRENT_URL
  if (!url) return null
  assertHttpUrl('QBITTORRENT_URL', url)
  const requireQbittorrentVar = (name: string) => requireVar(env, name, 'QBITTORRENT_URL')
  return { url, username: requireQbittorrentVar('QBITTORRENT_USER'), password: requireQbittorrentVar('QBITTORRENT_PASS') }
}

function parseSonarr(env: ServerEnv): SonarrConfig | null {
  const url = env.SONARR_URL
  if (!url) return null
  assertHttpUrl('SONARR_URL', url)
  return { url, apiKey: requireVar(env, 'SONARR_API_KEY', 'SONARR_URL') }
}

function parseTdarr(env: ServerEnv): TdarrConfig | null {
  const url = env.TDARR_URL
  const apiKey = env.TDARR_API_KEY || null
  if (!url) {
    if (apiKey) throw new Error('TDARR_API_KEY definida sem TDARR_URL')
    return null
  }
  assertHttpUrl('TDARR_URL', url)
  return { url, apiKey }
}

function parseAniList(env: ServerEnv): AniListConfig {
  const url = env.ANILIST_URL || DEFAULT_ANILIST_URL
  assertHttpUrl('ANILIST_URL', url)
  return { url }
}

function parseAnimeList(env: ServerEnv): AnimeListConfig {
  const url = env.ANIME_LIST_URL || DEFAULT_ANIME_LIST_URL
  assertHttpUrl('ANIME_LIST_URL', url)
  return { url, dataDir: parseDataDir(env) }
}

function parseDataDir(env: ServerEnv): string {
  const dataDir = env.DATA_DIR || DEFAULT_DATA_DIR
  if (!isAbsolute(dataDir)) throw new Error(`DATA_DIR inválida: "${dataDir}", esperado caminho absoluto`)
  return dataDir
}

function parseLingarr(env: ServerEnv): LingarrConfig | null {
  const url = env.LINGARR_URL
  if (!url) return null
  assertHttpUrl('LINGARR_URL', url)
  return { url }
}

function parseTranslator(env: ServerEnv): TranslatorConfig | null {
  const url = env.TRADUTOR_URL
  if (!url) return null
  assertHttpUrl('TRADUTOR_URL', url)
  return { url }
}

function parseMangas(env: ServerEnv): MangasConfig | null {
  const url = env.VITE_MANGAS_API_URL
  if (!url) return null
  assertHttpUrl('VITE_MANGAS_API_URL', url)
  return { url }
}

function parseSonarrUpload(env: ServerEnv, sonarr: SonarrConfig | null): SonarrUploadConfig | null {
  const dir = env.SONARR_UPLOAD_DIR
  if (!dir) return null
  const invalid = (reason: string) => new Error(`SONARR_UPLOAD_DIR inválida: "${dir}", ${reason}`)
  if (!sonarr) throw invalid('exige SONARR_URL definida')
  if (!isAbsolute(dir)) throw invalid('esperado caminho absoluto')
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw invalid('esperado pasta existente')
  if (!isWritable(dir)) throw invalid('pasta sem permissão de escrita')
  return { dir }
}

/** What fits in a header; the message of a bad token must not repeat it. */
const TOKEN_SHAPE = /^[\x21-\x7e]+$/

function parseAnimesFhd(env: ServerEnv, sonarr: SonarrConfig | null): AnimesFhdConfig | null {
  const downloadDir = env.ANIMESFHD_DOWNLOAD_DIR
  if (!downloadDir) return null
  if (!sonarr) throw new Error(`ANIMESFHD_DOWNLOAD_DIR inválida: "${downloadDir}", exige SONARR_URL definida`)
  if (!isAbsolute(downloadDir)) throw new Error(`ANIMESFHD_DOWNLOAD_DIR inválida: "${downloadDir}", esperado caminho absoluto`)
  const accessToken = env.ANIMESFHD_ACCESS_TOKEN || null
  if (accessToken && !TOKEN_SHAPE.test(accessToken)) throw new Error('ANIMESFHD_ACCESS_TOKEN inválida: esperado texto sem espaços nem quebras de linha')
  return { downloadDir, accessToken }
}

function isWritable(dir: string): boolean {
  try {
    accessSync(dir, constants.W_OK)
    return true
  } catch {
    return false
  }
}

function assertHttpUrl(name: string, raw: string): void {
  const isHttp = URL.canParse(raw) && ['http:', 'https:'].includes(new URL(raw).protocol)
  if (!isHttp) throw new Error(`${name} inválida: "${raw}", esperado http(s)://host:porta`)
}

function requireVar(env: ServerEnv, name: string, enabledBy: string): string {
  const value = env[name]
  if (value) return value
  throw new Error(`${name} ausente: obrigatória quando ${enabledBy} está definida`)
}
