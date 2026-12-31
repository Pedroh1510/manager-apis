import { parse } from 'node:path'

/**
 * `unknown`: there is a subtitle, but not in which language. `unread`: Sonarr could not tell what the file or folder has.
 * Neither proves that English is missing.
 */
export type EnglishSubtitle = 'present' | 'absent' | 'unknown' | 'unread'

const ENGLISH = /^(en|eng|english)([-_].+)?$/i
const LANGUAGE_CODE = /^[a-z]{2,3}([-_][a-z0-9]+)?$/i
/** Short words of a subtitle name that say nothing about the language; `hi` is hearing impaired far more often than Hindi. */
const NOT_A_LANGUAGE = ['und', 'sdh', 'cc', 'hi']
const SUBTITLE_EXTENSIONS = ['.srt', '.ass', '.ssa', '.vtt', '.sub', '.idx', '.sup']

function languageOf(tags: string[]): EnglishSubtitle {
  if (tags.some((tag) => ENGLISH.test(tag))) return 'present'
  return tags.some((tag) => LANGUAGE_CODE.test(tag) && !NOT_A_LANGUAGE.includes(tag.toLowerCase())) ? 'absent' : 'unknown'
}

function subtitlesBeside(videoName: string, folderFiles: string[]): EnglishSubtitle[] {
  const prefix = `${parse(videoName).name}.`
  return folderFiles
    .filter((name) => name.startsWith(prefix) && SUBTITLE_EXTENSIONS.includes(parse(name).ext.toLowerCase()))
    .map((name) => languageOf(name.slice(prefix.length).split('.').slice(0, -1)))
}

/**
 * Whether the episode has an English subtitle, in the file or beside it.
 * Sonarr leaves tracks without a language out of the list, so an empty one counts as "no subtitle".
 * @example findEnglishSubtitle(['por'], 'Primal - S01E07.mkv', ['Primal - S01E07.mkv', 'Primal - S01E07.en.srt']) // 'present'
 */
export function findEnglishSubtitle(embedded: string[] | null, videoName: string, folderFiles: string[]): EnglishSubtitle {
  const found = [...(embedded ?? []).map((language) => languageOf([language])), ...subtitlesBeside(videoName, folderFiles)]
  if (found.includes('present')) return 'present'
  // Sonarr answers an empty list for a folder it cannot read, so the video has to be there.
  if (embedded === null || !folderFiles.includes(videoName)) return 'unread'
  return found.includes('unknown') ? 'unknown' : 'absent'
}
