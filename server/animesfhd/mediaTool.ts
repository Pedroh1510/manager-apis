import { spawn } from 'node:child_process'
import { DubbedSiteError, toDubbedSiteError } from './siteErrors.js'

const MAX_STDERR_CHARS = 2000
const MAX_STDOUT_BYTES = 64 * 1024

/**
 * How ffmpeg and ffprobe open a file that came from outside: only as MP4 and only from the disk, so a playlist inside
 * it cannot make them open other addresses. Goes right before the input.
 */
export const UNTRUSTED_MP4 = ['-protocol_whitelist', 'file', '-f', 'mp4']

export interface MediaToolRun {
  /** For the messages, e.g. `ffprobe` */
  name: string
  /** Name or path of the executable. */
  program: string
  args: string[]
  /** Carries the deadline too. */
  signal: AbortSignal
  /** The message when it exits with an error. */
  failure: string
}

/**
 * Runs ffmpeg or ffprobe and gives back what it printed, up to 64 KB.
 * @example await runMediaTool({ name: 'ffprobe', program: 'ffprobe', args, signal, failure: 'não consegui ler o vídeo' })
 */
export function runMediaTool({ name, program, args, signal, failure }: MediaToolRun): Promise<string> {
  return new Promise((resolve, reject) => {
    const output: Buffer[] = []
    let size = 0
    let stderr = ''
    // An array of arguments and no shell: nothing in a path is read as a command.
    const tool = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], shell: false, signal, killSignal: 'SIGKILL' })
    tool.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size <= MAX_STDOUT_BYTES) return void output.push(chunk)
      tool.kill('SIGKILL')
      reject(new DubbedSiteError(`resposta do ${name} grande demais`))
    })
    tool.stderr.on('data', (chunk: Buffer) => (stderr = (stderr + String(chunk)).slice(-MAX_STDERR_CHARS)))
    tool.once('error', (error: NodeJS.ErrnoException) => reject(error.code === 'ENOENT' ? new DubbedSiteError(`${name} não encontrado no servidor`) : toDubbedSiteError(error, name, signal)))
    tool.once('close', (code) => {
      if (code === 0) return resolve(Buffer.concat(output).toString())
      reject(new DubbedSiteError(`${failure} (${name} saiu com ${code})`, { cause: stderr }))
    })
  })
}
