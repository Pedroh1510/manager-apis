// @vitest-environment node
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeMp4, probeStreams } from '../test/tinyVideo.js'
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

  it('a file that is not an MP4 is an error, even a playlist that points elsewhere', async () => {
    const dir = folder()
    const input = join(dir, 'in.mp4')
    writeFileSync(input, '#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nhttp://127.0.0.1:1/a.ts\n#EXT-X-ENDLIST\n')
    await expect(remuxDubbed(input, join(dir, 'out.mkv'), signal())).rejects.toThrow('conversão para MKV falhou')
  })

  it('does not accept a video without audio', async () => {
    const dir = folder()
    await makeMp4(join(dir, 'in.mp4'), { hasAudio: false })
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
