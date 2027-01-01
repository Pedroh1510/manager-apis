// @vitest-environment node
import { chmodSync, existsSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { FsSubtitleFiles } from './subtitleFiles.js'

let base: string
let root: string
let seriesDir: string
let video: string

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'manager-apis-series-'))
  root = join(base, 'tv')
  seriesDir = join(root, 'Monster Eater')
  video = join(seriesDir, 'Season 1', 'S01E05.mkv')
  mkdirSync(dirname(video), { recursive: true })
  writeFileSync(video, '12345')
})

describe('FsSubtitleFiles', () => {
  it('is ready when the folder exists and is writable', async () => {
    await expect(new FsSubtitleFiles(root).assertReady()).resolves.toBeUndefined()
  })

  it('is not ready with a relative, missing, read-only folder or a file', async () => {
    const readOnly = join(base, 'read-only')
    mkdirSync(readOnly)
    chmodSync(readOnly, 0o555)
    for (const dir of ['tv', join(base, 'missing'), readOnly, video]) {
      await expect(new FsSubtitleFiles(dir).assertReady(), dir).rejects.toThrow(`SONARR_SERIES_DIR inválida: "${dir}"`)
    }
  })

  it('lists the regular files of the folder of a video, without links and folders', async () => {
    writeFileSync(join(dirname(video), 'S01E05.th.srt'), 'x')
    symlinkSync(video, join(dirname(video), 'S01E05.vi.srt'))
    mkdirSync(join(dirname(video), 'S01E05.de.srt'))
    expect((await new FsSubtitleFiles(root).listBeside({ path: video, size: 5 }, seriesDir)).sort()).toEqual(['S01E05.mkv', 'S01E05.th.srt'])
  })

  it('refuses a video outside the series folder, and a series outside the root', async () => {
    const files = new FsSubtitleFiles(root)
    const outside = join(root, 'Monster Eater 2', 'S01E05.mkv')
    mkdirSync(dirname(outside))
    writeFileSync(outside, '12345')
    await expect(files.listBeside({ path: outside, size: 5 }, seriesDir)).rejects.toThrow('fora da pasta da série')
    await expect(files.listBeside({ path: `${seriesDir}/../Monster Eater 2/S01E05.mkv`, size: 5 }, seriesDir)).rejects.toThrow('fora da pasta da série')
    await expect(files.listBeside({ path: outside, size: 5 }, root)).rejects.toThrow('fora de')
    await expect(files.listBeside({ path: join(base, 'other', 'a.mkv'), size: 5 }, join(base, 'other'))).rejects.toThrow('fora de')
  })

  it('refuses a folder reached through a link', async () => {
    const linked = join(root, 'Linked')
    symlinkSync(seriesDir, linked)
    await expect(new FsSubtitleFiles(root).listBeside({ path: join(linked, 'Season 1', 'S01E05.mkv'), size: 5 }, linked)).rejects.toThrow('link simbólico')
  })

  it('refuses a video that is missing, is a link or changed size since Sonarr read it', async () => {
    const files = new FsSubtitleFiles(root)
    const link = join(dirname(video), 'link.mkv')
    symlinkSync(video, link)
    await expect(files.listBeside({ path: join(dirname(video), 'gone.mkv'), size: 5 }, seriesDir)).rejects.toThrow('ENOENT')
    await expect(files.listBeside({ path: link, size: 5 }, seriesDir)).rejects.toThrow('mudou')
    await expect(files.listBeside({ path: video, size: 6 }, seriesDir)).rejects.toThrow('mudou')
  })

  it('lists every regular file of a series, whatever the season folder', async () => {
    writeFileSync(join(seriesDir, 'poster.jpg'), 'x')
    writeFileSync(join(dirname(video), 'S01E05.pt.srt'), 'x')
    symlinkSync(video, join(dirname(video), 'S01E05.vi.srt'))
    expect((await new FsSubtitleFiles(root).listSeriesFiles(seriesDir)).sort()).toEqual([video, join(dirname(video), 'S01E05.pt.srt'), join(seriesDir, 'poster.jpg')].sort())
  })

  it('refuses to list a series outside the root, behind a link or missing', async () => {
    const files = new FsSubtitleFiles(root)
    symlinkSync(seriesDir, join(root, 'Linked'))
    await expect(files.listSeriesFiles(base)).rejects.toThrow('fora de')
    await expect(files.listSeriesFiles(`${root}/../other`)).rejects.toThrow('fora de')
    await expect(files.listSeriesFiles(join(root, 'Linked'))).rejects.toThrow('link simbólico')
    await expect(files.listSeriesFiles(join(root, 'Gone'))).rejects.toThrow('ENOENT')
  })

  it('removes one file', async () => {
    const subtitle = join(dirname(video), 'S01E05.th.srt')
    writeFileSync(subtitle, 'x')
    await new FsSubtitleFiles(root).remove(subtitle)
    expect([existsSync(subtitle), existsSync(video)]).toEqual([false, true])
  })
})
