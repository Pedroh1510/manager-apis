import { parse } from 'node:path'

/** A subtitle beside the video that repeats one of its embedded tracks. */
export interface ExtractedSubtitle {
  name: string
  /** ISO 639 code without region, e.g. `zh` for `zh-Hans` and `chi` */
  language: string
}

/** Lingarr translates from English into Portuguese, so these two are never deleted. */
const KEPT_LANGUAGES = ['en', 'pt']
/**
 * Codes that name a language but say something else in a subtitle name or track: `hi` and `sdh` are hearing impaired, `br`
 * is often pt-BR, and the others mean "several" or "none".
 */
const AMBIGUOUS_CODES = ['hi', 'sdh', 'br', 'mul', 'zxx']
const NOTES = ['forced', 'sdh', 'cc', 'hi']
/** Language, script and region: `th`, `tha`, `zh-Hans`, `pt-BR`, `es-419`. */
const LANGUAGE_TAG = /^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?$/i
const SUBTITLE_EXTENSION = '.srt'

const languageNames = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' })

/** Folds 2 and 3 letter codes into one (`chi`, `zho` and `zh-Hans` are `zh`); null when not surely a language. */
export function toLanguage(code: string): string | null {
  const tag = code.replaceAll('_', '-')
  if (!LANGUAGE_TAG.test(tag) || AMBIGUOUS_CODES.includes(tag.toLowerCase())) return null
  const { language } = new Intl.Locale(tag)
  return languageNames.of(language) ? language : null
}

/** The language of `<video>.<language>[.forced|.sdh|.cc|.hi].srt`; null for any other name. */
function languageOfName(name: string, videoStem: string): string | null {
  const { name: stem, ext } = parse(name)
  if (ext.toLowerCase() !== SUBTITLE_EXTENSION || !stem.startsWith(`${videoStem}.`)) return null
  const [code, ...notes] = stem.slice(videoStem.length + 1).split('.')
  return notes.every((note) => NOTES.includes(note.toLowerCase())) ? toLanguage(code) : null
}

/**
 * The embedded languages whose copies beside the video may be deleted.
 * @example removableLanguages(['eng', 'por', 'chi']) // Set { 'zh' }
 */
export function removableLanguages(embedded: string[] | null): Set<string> {
  const languages = (embedded ?? []).map(toLanguage).filter((language) => language !== null)
  return new Set(languages.filter((language) => !KEPT_LANGUAGES.includes(language)))
}

/**
 * The subtitles that repeat an embedded track of the video. In doubt a file is left out, because what this returns is deleted.
 * @example findExtractedSubtitles(['eng', 'tha'], 'E01.mkv', ['E01.en.srt', 'E01.th.srt']) // [{ name: 'E01.th.srt', language: 'th' }]
 */
export function findExtractedSubtitles(embedded: string[] | null, videoName: string, folderFiles: string[]): ExtractedSubtitle[] {
  const removable = removableLanguages(embedded)
  const videoStem = parse(videoName).name
  return folderFiles.flatMap((name) => {
    const language = languageOfName(name, videoStem)
    return language !== null && removable.has(language) ? [{ name, language }] : []
  })
}
