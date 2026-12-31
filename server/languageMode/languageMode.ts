import type { QualityProfile } from '../sonarr/seriesProfile.js'

/** What a series accepts: pt-BR subtitles, English subtitles that Lingarr translates, or pt-BR audio only. */
export const LANGUAGE_MODES = ['subtitled', 'translated', 'dubbed'] as const
export type LanguageMode = (typeof LANGUAGE_MODES)[number]

/** The quality list a profile keeps whatever its language mode: everything, or 720p and 1080p. */
export const RESOLUTIONS = ['any', 'hd'] as const
export type Resolution = (typeof RESOLUTIONS)[number]

/** What a Sonarr profile name says. */
export interface ProfileMeaning {
  resolution: Resolution
  mode: LanguageMode
}

const RESOLUTION_PREFIXES: Record<Resolution, string> = { any: 'Any', hd: 'HD' }
const MODE_SUFFIXES: Record<LanguageMode, string> = {
  subtitled: 'Legenda pt-BR',
  translated: 'EN + tradução',
  dubbed: 'Dublado',
}
/** The profiles from before the modes existed; they behave as pt-BR subtitles. */
const LEGACY_PROFILES: Record<string, Resolution> = { Any: 'any', 'HD - 720p/1080p': 'hd' }

const profileNameOf = ({ resolution, mode }: ProfileMeaning): string => `${RESOLUTION_PREFIXES[resolution]} · ${MODE_SUFFIXES[mode]}`

const MEANINGS = new Map<string, ProfileMeaning>([
  ...Object.entries(LEGACY_PROFILES).map(([name, resolution]): [string, ProfileMeaning] => [name, { resolution, mode: 'subtitled' }]),
  ...RESOLUTIONS.flatMap((resolution) => LANGUAGE_MODES.map((mode): [string, ProfileMeaning] => [profileNameOf({ resolution, mode }), { resolution, mode }])),
])

/** The series sits in a profile that no mode maps to, so its resolution is unknown (409). */
export class ProfileWithoutModeError extends Error {
  constructor(profileName: string) {
    super(`O perfil "${profileName}" do Sonarr não tem modo de idioma: troque o perfil da série no Sonarr`)
  }
}

/** Sonarr lacks the profile the mode needs (409). */
export class MissingProfileError extends Error {
  constructor(profileName: string) {
    super(`O perfil "${profileName}" não existe no Sonarr: crie-o para usar este modo`)
  }
}

const meaningOf = (profileName: string): ProfileMeaning => {
  const meaning = MEANINGS.get(profileName)
  if (!meaning) throw new ProfileWithoutModeError(profileName)
  return meaning
}

/** @example languageModeOf('HD · Dublado') // 'dubbed' */
export function languageModeOf(profileName: string): LanguageMode {
  return meaningOf(profileName).mode
}

/**
 * The profile that gives `mode` with the same quality list (Any or HD) as the current one.
 * @example findProfileFor('dubbed', 'HD · Legenda pt-BR', profiles).name // 'HD · Dublado'
 */
export function findProfileFor(mode: LanguageMode, currentName: string, profiles: QualityProfile[]): QualityProfile {
  return findProfileOf({ resolution: meaningOf(currentName).resolution, mode }, profiles)
}

/**
 * The profile of a resolution and mode chosen from scratch, as when adding a series.
 * @example findProfileOf({ resolution: 'hd', mode: 'dubbed' }, profiles).name // 'HD · Dublado'
 */
export function findProfileOf(meaning: ProfileMeaning, profiles: QualityProfile[]): QualityProfile {
  const name = profileNameOf(meaning)
  const profile = profiles.find((item) => item.name === name)
  if (!profile) throw new MissingProfileError(name)
  return profile
}

/** A profile of `GET /api/sonarr/add-options`, by what it means instead of its name. */
export interface LanguageProfile {
  id: number
  resolution: Resolution
  languageMode: LanguageMode
}

/**
 * Leaves out the profiles that no mode maps to.
 * @example toLanguageProfiles([{ id: 36, name: 'HD · Dublado' }, { id: 2, name: 'SD' }]) // [{ id: 36, resolution: 'hd', languageMode: 'dubbed' }]
 */
export function toLanguageProfiles(profiles: QualityProfile[]): LanguageProfile[] {
  return profiles.flatMap(({ id, name }) => {
    const meaning = MEANINGS.get(name)
    return meaning ? [{ id, resolution: meaning.resolution, languageMode: meaning.mode }] : []
  })
}
