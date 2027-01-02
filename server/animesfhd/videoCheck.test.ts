// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CLIP_SECONDS, makeMp4, type ClipOptions } from '../test/tinyVideo.js'
import { checkEpisodeVideo } from './videoCheck.js'

const signal = () => AbortSignal.timeout(20_000)
/** Several clips are encoded in one test, slow in a busy CI. */
const CLIPS_TIMEOUT_MS = 30_000
const newPath = (name: string) => join(mkdtempSync(join(tmpdir(), 'afhd-')), name)

async function check(clip: ClipOptions, expectedSeconds = CLIP_SECONDS): Promise<string> {
  const path = newPath('in.mp4')
  await makeMp4(path, clip)
  return checkEpisodeVideo(path, expectedSeconds, signal())
}

/** A program that stands in for ffprobe. */
function fakeProbe(script: string): string {
  const path = newPath('ffprobe')
  writeFileSync(path, `#!/bin/sh\n${script}\n`, { mode: 0o755 })
  return path
}
const probeSaying = (answer: unknown) => fakeProbe(`cat <<'END'\n${typeof answer === 'string' ? answer : JSON.stringify(answer)}\nEND`)

describe('checkEpisodeVideo', () => {
  it('accepts the codecs an episode may have', { timeout: CLIPS_TIMEOUT_MS }, async () => {
    await check({})
    await check({ videoCodec: 'libx265', audioCodecs: ['eac3'] })
    await check({ audioCodecs: ['ac3', 'aac'] })
    await check({ audioCodecs: ['libopus'], hasExtras: true })
  })

  it('refuses other tracks', { timeout: CLIPS_TIMEOUT_MS }, async () => {
    await expect(check({ videoCodec: 'mpeg4' })).rejects.toThrow('vídeo em formato não aceito (esperado h264 ou hevc)')
    await expect(check({ videoTracks: 2 })).rejects.toThrow('esperada exatamente 1 faixa de vídeo, o arquivo tem 2')
    await expect(check({ videoTracks: 0 })).rejects.toThrow('o arquivo tem 0')
    await expect(check({ audioCodecs: [] })).rejects.toThrow('o arquivo não tem áudio')
    await expect(check({ audioCodecs: ['libmp3lame'] })).rejects.toThrow('áudio em formato não aceito (esperado aac, ac3, eac3 ou opus)')
    // The remux copies the first one.
    await expect(check({ audioCodecs: ['libmp3lame', 'aac'] })).rejects.toThrow('áudio em formato não aceito')
  })

  it('the duration may be 25% away from the one of the episode', async () => {
    const probe = (duration: unknown) => probeSaying({ streams: [{ codec_type: 'video', codec_name: 'h264', width: 1280, height: 720 }, { codec_type: 'audio', codec_name: 'aac' }], format: { duration } })
    const checkDuration = (duration: unknown) => checkEpisodeVideo('/x.mp4', 1440, signal(), probe(duration))
    for (const duration of ['1080.0', '1440', '1800.0']) await checkDuration(duration)
    await expect(checkDuration('1079')).rejects.toThrow('duração fora do esperado: o vídeo tem 17:59 e o episódio, 24:00')
    await expect(checkDuration('1801')).rejects.toThrow('o vídeo tem 30:01')
    for (const duration of [undefined, 'N/A', '', '-1', 'Infinity', 1440]) await expect(checkDuration(duration)).rejects.toThrow('não informa a duração')
  })

  it('gives the quality of the measured resolution', async () => {
    const measure = (width: unknown, height: unknown) => checkEpisodeVideo('/x.mp4', 1440, signal(), probeSaying({ streams: [{ codec_type: 'video', codec_name: 'h264', width, height }, { codec_type: 'audio', codec_name: 'aac' }], format: { duration: '1440' } }))
    const sizes: [number, number, string][] = [[854, 480, '480p'], [960, 720, '720p'], [1280, 720, '720p'], [1280, 536, '720p'], [1440, 1080, '1080p'], [1920, 800, '1080p'], [1920, 1080, '1080p'], [3840, 2160, '2160p']]
    for (const [width, height, resolution] of sizes) expect(await measure(width, height), `${width}x${height}`).toBe(`WEBDL-${resolution}`)
    for (const [width, height] of [[undefined, 720], [0, 0], ['1280', '720']]) await expect(measure(width, height)).rejects.toThrow('não informa a resolução')
    expect(await check({})).toBe('WEBDL-480p')
  })

  it('reads the file only as MP4: a playlist is refused', async () => {
    const path = newPath('in.mp4')
    writeFileSync(path, '#EXTM3U\n#EXTINF:1,\nhttp://127.0.0.1:1/a.ts\n#EXT-X-ENDLIST\n')
    await expect(checkEpisodeVideo(path, 1, signal())).rejects.toThrow('não consegui ler o vídeo baixado')
  })

  it('does not trust the answer of ffprobe', async () => {
    for (const answer of ['not json', '[]', 'null', { streams: 1, format: {} }, { format: { duration: '1' } }, { streams: [null, 3], format: null }]) {
      await expect(checkEpisodeVideo('/x.mp4', 1, signal(), probeSaying(answer)), JSON.stringify(answer)).rejects.toThrow(/^(resposta do ffprobe em formato inesperado|esperada exatamente 1 faixa)/)
    }
  })

  it('has limits of output and time, and says when ffprobe is missing', async () => {
    await expect(checkEpisodeVideo('/x.mp4', 1, signal(), fakeProbe('exec yes'))).rejects.toThrow('resposta do ffprobe grande demais')
    await expect(checkEpisodeVideo('/x.mp4', 1, AbortSignal.timeout(100), fakeProbe('exec sleep 20'))).rejects.toThrow('tempo esgotado em ffprobe')
    await expect(checkEpisodeVideo('/x.mp4', 1, signal(), '/nao/existe')).rejects.toThrow('ffprobe não encontrado no servidor')
  })
})
