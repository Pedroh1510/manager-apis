// @vitest-environment node
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { FileSeriesLinks } from './seriesLinks.js'

const dataDir = () => mkdtempSync(join(tmpdir(), 'manager-apis-data-'))
const duke = { seriesId: 7, entryId: 'afhd:1571779894047989', name: 'Shinigami Bocchan (Dublado)' }

describe('FileSeriesLinks', () => {
  it('keeps one link per series between restarts', async () => {
    const dir = dataDir()
    const links = new FileSeriesLinks(dir)
    expect(await links.find(7)).toBeNull()
    await Promise.all([links.save({ ...duke, entryId: 'afhd:1' }), links.save({ ...duke, seriesId: 8 }), links.save(duke)])
    expect(await new FileSeriesLinks(dir).find(7)).toEqual(duke)
    expect(await new FileSeriesLinks(dir).find(8)).toEqual({ ...duke, seriesId: 8 })
  })

  it('removes only the link of that series', async () => {
    const links = new FileSeriesLinks(dataDir())
    await links.save(duke)
    await links.save({ ...duke, seriesId: 8 })
    await links.remove(7)
    expect([await links.find(7), (await links.find(8))?.seriesId]).toEqual([null, 8])
  })

  it('an unreadable file is an error, never an empty list', async () => {
    const dir = dataDir()
    writeFileSync(join(dir, 'series-no-animesfhd.json'), '{')
    await expect(new FileSeriesLinks(dir).find(7)).rejects.toThrow('Séries no AnimesFHD ilegíveis')
  })
})
