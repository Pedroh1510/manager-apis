import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)

/** One second of test pattern, and a tone with the undefined language the AnimesFHD files have. */
export async function makeMp4(path: string, { hasAudio = true } = {}): Promise<void> {
  const audio = hasAudio ? ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'aac'] : []
  await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=64x36:rate=5', ...audio, '-c:v', 'mpeg4', '-y', path])
}

export interface ProbedStream {
  type: string
  codec: string
  language: string | undefined
}

export async function probeStreams(path: string): Promise<{ format: string; streams: ProbedStream[] }> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path])
  const probed = JSON.parse(stdout) as { format: { format_name: string }; streams: { codec_type: string; codec_name: string; tags?: { language?: string } }[] }
  return {
    format: probed.format.format_name,
    streams: probed.streams.map(({ codec_type, codec_name, tags }) => ({ type: codec_type, codec: codec_name, language: tags?.language })),
  }
}
