// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EXTRAS_MARK, makeMp4, probeStreams } from '../test/tinyVideo.js'
import { remuxDubbed } from './remux.js'

const folder = () => mkdtempSync(join(tmpdir(), 'afhd-'))
const signal = () => AbortSignal.timeout(20_000)

describe('remuxDubbed', () => {
  it('puts the same video and audio in an MKV, with the audio marked as Portuguese', async () => {
    const dir = folder()
    const [input, output] = [join(dir, 'in.mp4'), join(dir, 'out.mkv')]
    await makeMp4(input)
    await remuxDubbed(input, output, signal())
    const [before, after] = [await probeStreams(input), await probeStreams(output)]
    expect(after.format).toContain('matroska')
    expect(after.streams.map(({ type, language }) => [type, language])).toEqual([['video', undefined], ['audio', 'por']])
    expect(after.streams.map(({ codec }) => codec)).toEqual(before.streams.map(({ codec }) => codec))
  })

  it('leaves subtitles, chapters, metadata and the other tracks behind', async () => {
    const dir = folder()
    const [input, output] = [join(dir, 'in.mp4'), join(dir, 'out.mkv')]
    await makeMp4(input, { hasExtras: true, audioCodecs: ['aac', 'ac3'], videoTracks: 2 })
    const before = await probeStreams(input)
    expect([before.chapters, before.streams.some(({ type }) => type === 'subtitle'), before.raw.split(EXTRAS_MARK).length > 4]).toEqual([1, true, true])
    await remuxDubbed(input, output, signal())
    const after = await probeStreams(output)
    expect(after.streams).toEqual([{ type: 'video', codec: 'h264', language: undefined }, { type: 'audio', codec: 'aac', language: 'por' }])
    expect(after.chapters).toBe(0)
    expect(after.raw).not.toContain(EXTRAS_MARK)
    expect(readFileSync(output).includes(EXTRAS_MARK)).toBe(false)
  })

  it('a file that is not an MP4 is an error, even a playlist that points elsewhere', async () => {
    const dir = folder()
    const input = join(dir, 'in.mp4')
    writeFileSync(input, '#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nhttp://127.0.0.1:1/a.ts\n#EXT-X-ENDLIST\n')
    await expect(remuxDubbed(input, join(dir, 'out.mkv'), signal())).rejects.toThrow('conversão para MKV falhou')
  })

  it('does not accept a video without audio', async () => {
    const dir = folder()
    await makeMp4(join(dir, 'in.mp4'), { audioCodecs: [] })
    await expect(remuxDubbed(join(dir, 'in.mp4'), join(dir, 'out.mkv'), signal())).rejects.toThrow('conversão para MKV falhou')
  })

  it('does not read a name as shell or option', async () => {
    const dir = folder()
    const input = join(dir, 'in.mp4')
    await makeMp4(input)
    await remuxDubbed(input, join(dir, '$(touch hacked);-y.mkv'), signal())
    expect(existsSync(join(dir, 'hacked')) || existsSync('hacked')).toBe(false)
  })

  it('says when ffmpeg is missing, and stops when asked', async () => {
    await expect(remuxDubbed('/a.mp4', '/b.mkv', signal(), 'ffmpeg-que-nao-existe')).rejects.toThrow('ffmpeg não encontrado')
    await expect(remuxDubbed('/a.mp4', '/b.mkv', AbortSignal.abort())).rejects.toThrow()
  })
})
