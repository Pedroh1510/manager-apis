import type { QualityProfile } from '../sonarr/seriesProfile.js'

/** What a series accepts: pt-BR subtitles, English subtitles that Lingarr translates, or pt-BR audio only. */
export const LANGUAGE_MODES = ['subtitled', 'translated', 'dubbed'] as const
export type LanguageMode = (typeof LANGUAGE_MODES)[number]

/** The quality list a profile keeps whatever its language mode. */
type ProfileKind = 'Any' | 'HD'

interface ProfileMeaning {
  kind: ProfileKind
  mode: LanguageMode
}

const PROFILE_KINDS: ProfileKind[] = ['Any', 'HD']
const MODE_SUFFIXES: Record<LanguageMode, string> = {
  subtitled: 'Legenda pt-BR',
  translated: 'EN + tradução',
  dubbed: 'Dublado',
}
/** The profiles from before the modes existed; they behave as pt-BR subtitles. */
const LEGACY_PROFILES: Record<string, ProfileKind> = { Any: 'Any', 'HD - 720p/1080p': 'HD' }

const profileNameOf = ({ kind, mode }: ProfileMeaning): string => `${kind} · ${MODE_SUFFIXES[mode]}`

const MEANINGS = new Map<string, ProfileMeaning>([
  ...Object.entries(LEGACY_PROFILES).map(([name, kind]): [string, ProfileMeaning] => [name, { kind, mode: 'subtitled' }]),
  ...PROFILE_KINDS.flatMap((kind) => LANGUAGE_MODES.map((mode): [string, ProfileMeaning] => [profileNameOf({ kind, mode }), { kind, mode }])),
])

/** The series sits in a profile that no mode maps to, so its kind is unknown (409). */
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
  const name = profileNameOf({ kind: meaningOf(currentName).kind, mode })
  const profile = profiles.find((item) => item.name === name)
  if (!profile) throw new MissingProfileError(name)
  return profile
}
