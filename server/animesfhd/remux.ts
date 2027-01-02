import { spawn } from 'node:child_process'
import { AnimesFhdError, toAnimesFhdError } from './animesFhdErrors.js'

const FFMPEG = 'ffmpeg'
/** ISO 639-2, as Sonarr and Jellyfin read it. */
const DUBBED_LANGUAGE = 'por'
const MAX_STDERR_CHARS = 2000

/**
 * The file came from outside, so ffmpeg reads it only as MP4 and only from the disk: a playlist inside it cannot make
 * ffmpeg open other addresses.
 */
function remuxArguments(input: string, output: string): string[] {
  return [
    '-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-f', 'mp4', '-i', `file:${input}`,
    '-map', '0:v:0', '-map', '0:a:0', '-c', 'copy', '-metadata:s:a:0', `language=${DUBBED_LANGUAGE}`, '-f', 'matroska', `file:${output}`,
  ]
}

const isMissingProgram = (error: NodeJS.ErrnoException) => error.code === 'ENOENT'

/**
 * MP4 to MKV without re-encoding, with the only audio marked as Portuguese (the site leaves it undefined).
 * @example await remuxDubbed('/downloads/animesfhd/x/video.mp4', '/downloads/animesfhd/x/S02E01.mkv', signal)
 */
export function remuxDubbed(input: string, output: string, signal: AbortSignal, program = FFMPEG): Promise<void> {
  return new Promise((resolve, reject) => {
    let stderr = ''
    // An array of arguments and no shell: nothing in a path is read as a command.
    const ffmpeg = spawn(program, remuxArguments(input, output), { stdio: ['ignore', 'ignore', 'pipe'], shell: false, signal, killSignal: 'SIGKILL' })
    ffmpeg.stderr.on('data', (chunk: Buffer) => (stderr = (stderr + String(chunk)).slice(-MAX_STDERR_CHARS)))
    ffmpeg.once('error', (error) => reject(isMissingProgram(error) ? new AnimesFhdError('ffmpeg não encontrado no servidor') : toAnimesFhdError(error, 'ffmpeg', signal)))
    ffmpeg.once('close', (code) => {
      if (code === 0) return resolve()
      reject(new AnimesFhdError(`conversão para MKV falhou (ffmpeg saiu com ${code})`, { cause: stderr }))
    })
  })
}
