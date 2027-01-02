import { runMediaTool, UNTRUSTED_MP4 } from './mediaTool.js'

const FFMPEG = 'ffmpeg'
/** ISO 639-2, as Sonarr and Jellyfin read it. */
const DUBBED_LANGUAGE = 'por'

/** Only the first video and the first audio go on: no subtitle, attachment, data, chapter or metadata of the file. */
function remuxArguments(input: string, output: string): string[] {
  return [
    '-nostdin', '-v', 'error', ...UNTRUSTED_MP4, '-i', `file:${input}`,
    '-map', '0:v:0', '-map', '0:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
    '-c', 'copy', '-metadata:s:a:0', `language=${DUBBED_LANGUAGE}`, '-f', 'matroska', `file:${output}`,
  ]
}

/**
 * MP4 to MKV without re-encoding, with the only audio marked as Portuguese (the site leaves it undefined).
 * @example await remuxDubbed('/downloads/animesfhd/x/video.mp4', '/downloads/animesfhd/x/S02E01.mkv', signal)
 */
export async function remuxDubbed(input: string, output: string, signal: AbortSignal, program = FFMPEG): Promise<void> {
  await runMediaTool({ name: FFMPEG, program, args: remuxArguments(input, output), signal, failure: 'conversão para MKV falhou' })
}
