import { AnimesFhdError } from './animesFhdErrors.js'
import { runMediaTool, UNTRUSTED_MP4 } from './mediaTool.js'

const FFPROBE = 'ffprobe'
/** As ffprobe calls them. */
const VIDEO_CODECS = ['h264', 'hevc']
const AUDIO_CODECS = ['aac', 'ac3', 'eac3', 'opus']
/** Sonarr rounds the duration to minutes and counts the breaks some releases cut. */
const DURATION_TOLERANCE = 0.25

interface ProbedVideo {
  tracks: { type: unknown; codec: unknown }[]
  /** null when the file does not say. */
  seconds: number | null
}

/** Only the fields read here are asked, so the texts of the file do not even reach this process. */
const probeArguments = (path: string) => ['-v', 'error', ...UNTRUSTED_MP4, '-show_entries', 'stream=codec_type,codec_name:format=duration', '-of', 'json', `file:${path}`]

const asRecord = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {})

function parseProbe(text: string): ProbedVideo {
  const { streams, format } = asRecord(parseJson(text))
  if (!Array.isArray(streams)) throw new AnimesFhdError(`resposta do ffprobe em formato inesperado: recebido ${typeof streams}, esperada a lista de faixas`)
  const { duration } = asRecord(format)
  // ffprobe writes it as text, e.g. "1440.021000"
  const seconds = typeof duration === 'string' ? Number(duration) : Number.NaN
  return {
    tracks: streams.map(asRecord).map(({ codec_type, codec_name }) => ({ type: codec_type, codec: codec_name })),
    seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
  }
}

function parseJson(text: string): unknown {
  try {
    // nosemgrep: own-unvalidated-json-parse — typed as unknown; parseProbe checks each field
    return JSON.parse(text)
  } catch {
    throw new AnimesFhdError('resposta do ffprobe em formato inesperado: não é JSON')
  }
}

const isOneOf = (codecs: string[], codec: unknown) => typeof codec === 'string' && codecs.includes(codec)

function assertTracks(tracks: ProbedVideo['tracks']): void {
  const videos = tracks.filter(({ type }) => type === 'video')
  if (videos.length !== 1) throw new AnimesFhdError(`esperada exatamente 1 faixa de vídeo, o arquivo tem ${videos.length}`)
  if (!isOneOf(VIDEO_CODECS, videos[0].codec)) throw new AnimesFhdError('vídeo em formato não aceito (esperado h264 ou hevc)')
  // The remux copies the first audio, so that is the one that must be known.
  const audio = tracks.find(({ type }) => type === 'audio')
  if (!audio) throw new AnimesFhdError('o arquivo não tem áudio')
  if (!isOneOf(AUDIO_CODECS, audio.codec)) throw new AnimesFhdError('áudio em formato não aceito (esperado aac, ac3, eac3 ou opus)')
}

/** @example formatClock(1079.6) // '17:59' */
const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function assertDuration(seconds: number | null, expectedSeconds: number): void {
  if (seconds === null) throw new AnimesFhdError('o arquivo não informa a duração')
  if (Math.abs(seconds - expectedSeconds) <= expectedSeconds * DURATION_TOLERANCE) return
  throw new AnimesFhdError(`duração fora do esperado: o vídeo tem ${formatClock(seconds)} e o episódio, ${formatClock(expectedSeconds)}`)
}

/**
 * Lets through only what looks like the episode: one video track, known codecs, about the duration Sonarr gives it.
 * @example await assertEpisodeVideo('/downloads/animesfhd/x/video.mp4', 1440, signal)
 */
export async function assertEpisodeVideo(path: string, expectedSeconds: number, signal: AbortSignal, program = FFPROBE): Promise<void> {
  const { tracks, seconds } = parseProbe(await runMediaTool({ name: FFPROBE, program, args: probeArguments(path), signal, failure: 'não consegui ler o vídeo baixado' }))
  assertTracks(tracks)
  assertDuration(seconds, expectedSeconds)
}
