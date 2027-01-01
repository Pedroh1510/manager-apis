import { dirname, parse } from 'node:path'
import { toLanguage } from '../extractedSubtitles/extractedSubtitle.js'

/** The formats Lingarr reads and writes; it keeps the one of the source, so anime usually gets `.pt.ass`. */
const SUBTITLE_EXTENSIONS = ['.srt', '.ass', '.ssa']
/** A subtitle with one of these only covers signs, so the episode still lacks a real one. */
const PARTIAL_NOTES = ['forced']
const HEARING_IMPAIRED_NOTES = ['sdh', 'cc', 'hi']
/** ISO 639 for a subtitle that does not say its language. */
export const UNDETERMINED = 'und'

/** A subtitle file beside the video. */
export interface ExternalSubtitle {
  path: string
  /** ISO 639 code without region, or `und` */
  language: string
  isHearingImpaired: boolean
}

/** @example languageOfTrack('por') // 'pt' */
export function languageOfTrack(code: string): string {
  return toLanguage(code) ?? UNDETERMINED
}

/**
 * The subtitles beside a video, named `<video>.<language>[.<note>].<ext>`; forced ones are left out.
 * @example externalSubtitlesOf('/tv/E01.mkv', ['/tv/E01.en.srt']) // [{ path: '/tv/E01.en.srt', language: 'en', isHearingImpaired: false }]
 */
export function externalSubtitlesOf(videoPath: string, paths: string[]): ExternalSubtitle[] {
  const folder = dirname(videoPath)
  const stem = parse(videoPath).name
  return paths.flatMap((path) => {
    const { dir, name, ext } = parse(path)
    const isBeside = dir === folder && (name === stem || name.startsWith(`${stem}.`))
    if (!isBeside || !SUBTITLE_EXTENSIONS.includes(ext.toLowerCase())) return []
    const parts = name.slice(stem.length).toLowerCase().split('.').filter(Boolean)
    if (parts.some((part) => PARTIAL_NOTES.includes(part))) return []
    const notes = parts.filter((part) => HEARING_IMPAIRED_NOTES.includes(part))
    const language = parts.filter((part) => !notes.includes(part)).map(toLanguage).find((code) => code !== null)
    return [{ path, language: language ?? UNDETERMINED, isHearingImpaired: notes.length > 0 }]
  })
}
