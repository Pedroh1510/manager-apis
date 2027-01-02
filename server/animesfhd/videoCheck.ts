import { DubbedSiteError } from './siteErrors.js'
import { runMediaTool, UNTRUSTED_MP4 } from './mediaTool.js'

const FFPROBE = 'ffprobe'
/** As ffprobe calls them. */
const VIDEO_CODECS = ['h264', 'hevc']
const AUDIO_CODECS = ['aac', 'ac3', 'eac3', 'opus']
/** Sonarr rounds the duration to minutes and counts the breaks some releases cut. */
const DURATION_TOLERANCE = 0.25

interface ProbedVideo {
  tracks: { type: unknown; codec: unknown; width: unknown; height: unknown }[]
  /** null when the file does not say. */
  seconds: number | null
}

/** Only the fields read here are asked, so the texts of the file do not even reach this process. */
const probeArguments = (path: string) => ['-v', 'error', ...UNTRUSTED_MP4, '-show_entries', 'stream=codec_type,codec_name,width,height:format=duration', '-of', 'json', `file:${path}`]

const asRecord = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {})

function parseProbe(text: string): ProbedVideo {
  const { streams, format } = asRecord(parseJson(text))
  if (!Array.isArray(streams)) throw new DubbedSiteError(`resposta do ffprobe em formato inesperado: recebido ${typeof streams}, esperada a lista de faixas`)
  const { duration } = asRecord(format)
  // ffprobe writes it as text, e.g. "1440.021000"
  const seconds = typeof duration === 'string' ? Number(duration) : Number.NaN
  return {
    tracks: streams.map(asRecord).map(({ codec_type, codec_name, width, height }) => ({ type: codec_type, codec: codec_name, width, height })),
    seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
  }
}

function parseJson(text: string): unknown {
  try {
    // nosemgrep: own-unvalidated-json-parse — typed as unknown; parseProbe checks each field
    return JSON.parse(text)
  } catch {
    throw new DubbedSiteError('resposta do ffprobe em formato inesperado: não é JSON')
  }
}

const isOneOf = (codecs: string[], codec: unknown) => typeof codec === 'string' && codecs.includes(codec)

/** Gives back the video track. */
function checkTracks(tracks: ProbedVideo['tracks']): ProbedVideo['tracks'][number] {
  const videos = tracks.filter(({ type }) => type === 'video')
  if (videos.length !== 1) throw new DubbedSiteError(`esperada exatamente 1 faixa de vídeo, o arquivo tem ${videos.length}`)
  if (!isOneOf(VIDEO_CODECS, videos[0].codec)) throw new DubbedSiteError('vídeo em formato não aceito (esperado h264 ou hevc)')
  // The remux copies the first audio, so that is the one that must be known.
  const audio = tracks.find(({ type }) => type === 'audio')
  if (!audio) throw new DubbedSiteError('o arquivo não tem áudio')
  if (!isOneOf(AUDIO_CODECS, audio.codec)) throw new DubbedSiteError('áudio em formato não aceito (esperado aac, ac3, eac3 ou opus)')
  return videos[0]
}

/** @example formatClock(1079.6) // '17:59' */
const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

function assertDuration(seconds: number | null, expectedSeconds: number): void {
  if (seconds === null) throw new DubbedSiteError('o arquivo não informa a duração')
  if (Math.abs(seconds - expectedSeconds) <= expectedSeconds * DURATION_TOLERANCE) return
  throw new DubbedSiteError(`duração fora do esperado: o vídeo tem ${formatClock(seconds)} e o episódio, ${formatClock(expectedSeconds)}`)
}

/** Sonarr's names, with the largest frame of each; the last one takes what is larger. */
const QUALITIES = [
  { name: 'WEBDL-480p', maxWidth: 854, maxHeight: 576 },
  { name: 'WEBDL-720p', maxWidth: 1280, maxHeight: 720 },
  { name: 'WEBDL-1080p', maxWidth: 1920, maxHeight: 1080 },
  { name: 'WEBDL-2160p', maxWidth: Infinity, maxHeight: Infinity },
]

/** By the measured frame: what the site announces is not true. A wide film has fewer lines, so the width counts too. */
function qualityOf({ width, height }: ProbedVideo['tracks'][number]): string {
  const isSize = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0
  const quality = isSize(width) && isSize(height) && QUALITIES.find(({ maxWidth, maxHeight }) => width <= maxWidth && height <= maxHeight)
  if (!quality) throw new DubbedSiteError('o arquivo não informa a resolução')
  return quality.name
}

/**
 * Lets through only what looks like the episode: one video track, known codecs, about the duration Sonarr gives it.
 * Gives back the quality, by Sonarr's name, from the measured resolution.
 * @example await checkEpisodeVideo('/downloads/animesfhd/x/video.mp4', 1440, signal) // 'WEBDL-720p'
 */
export async function checkEpisodeVideo(path: string, expectedSeconds: number, signal: AbortSignal, program = FFPROBE): Promise<string> {
  const { tracks, seconds } = parseProbe(await runMediaTool({ name: FFPROBE, program, args: probeArguments(path), signal, failure: 'não consegui ler o vídeo baixado' }))
  const video = checkTracks(tracks)
  assertDuration(seconds, expectedSeconds)
  return qualityOf(video)
}
