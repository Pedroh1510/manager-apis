import { execFile } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'

const run = promisify(execFile)

export const CLIP_SECONDS = 1
/** Everything makeMp4 writes with `hasExtras`: none of it may reach the MKV. */
export const EXTRAS_MARK = 'nao-deveria-sobrar'

export interface ClipOptions {
  videoCodec?: string
  /** One track for each, e.g. `['aac', 'libmp3lame']` */
  audioCodecs?: string[]
  videoTracks?: number
  /** A subtitle, a chapter, and titles on the file and on the tracks. */
  hasExtras?: boolean
}

/** One second of test pattern, and a tone with the undefined language the AnimesFHD files have. */
export async function makeMp4(path: string, { videoCodec = 'libx264', audioCodecs = ['aac'], videoTracks = 1, hasExtras = false }: ClipOptions = {}): Promise<void> {
  const inputs = ['-f', 'lavfi', '-i', `testsrc=duration=${CLIP_SECONDS}:size=64x36:rate=5`, '-f', 'lavfi', '-i', `sine=frequency=440:duration=${CLIP_SECONDS}`]
  const maps = [...Array.from({ length: videoTracks }, () => ['-map', '0:v']), ...audioCodecs.map(() => ['-map', '1:a'])].flat()
  const codecs = ['-c:v', videoCodec, '-pix_fmt', 'yuv420p', ...audioCodecs.flatMap((codec, index) => [`-c:a:${index}`, codec])]
  const extras = hasExtras ? await writeExtras(path) : { inputs: [], outputs: [] }
  await run('ffmpeg', ['-v', 'error', ...inputs, ...extras.inputs, ...maps, ...codecs, ...extras.outputs, '-y', path])
}

async function writeExtras(path: string): Promise<{ inputs: string[]; outputs: string[] }> {
  const [subtitle, metadata] = [`${path}.srt`, `${path}.ffmeta`]
  await writeFile(subtitle, `1\n00:00:00,000 --> 00:00:00,900\n${EXTRAS_MARK}\n`)
  await writeFile(metadata, `;FFMETADATA1\ntitle=${EXTRAS_MARK}\ncomment=${EXTRAS_MARK}\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=900\ntitle=${EXTRAS_MARK}\n`)
  return {
    inputs: ['-i', subtitle, '-f', 'ffmetadata', '-i', metadata],
    outputs: ['-map', '2:s', '-c:s', 'mov_text', '-map_metadata', '3', '-map_chapters', '3', '-metadata:s:v:0', `handler_name=${EXTRAS_MARK}`, '-metadata:s:a:0', `handler_name=${EXTRAS_MARK}`],
  }
}

export interface ProbedStream {
  type: string
  codec: string
  language: string | undefined
}

export async function probeStreams(path: string): Promise<{ format: string; streams: ProbedStream[]; chapters: number; raw: string }> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-show_chapters', '-of', 'json', path])
  const probed = JSON.parse(stdout) as { format: { format_name: string }; chapters: unknown[]; streams: { codec_type: string; codec_name: string; tags?: { language?: string } }[] }
  return {
    format: probed.format.format_name,
    streams: probed.streams.map(({ codec_type, codec_name, tags }) => ({ type: codec_type, codec: codec_name, language: tags?.language })),
    chapters: probed.chapters.length,
    raw: stdout,
  }
}
