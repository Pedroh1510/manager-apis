// @vitest-environment node
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { FileTranslatedEpisodes, type TranslatedEpisode } from './translatedEpisodes.js'

const marked: TranslatedEpisode = {
  seriesId: 7, episodeId: 30, title: 'Ryddel - S01E12', replacedFileId: null, markedAt: '2027-01-02T12:00:00.000Z', request: null, withoutEnglish: null,
}
const again = { ...marked, markedAt: '2027-01-02T13:00:00.000Z', replacedFileId: 900 }
let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'translated-'))
})

describe('FileTranslatedEpisodes', () => {
  it('starts empty and survives a restart', async () => {
    const episodes = new FileTranslatedEpisodes(dir)
    expect(await episodes.list()).toEqual([])
    await Promise.all([episodes.add(marked), episodes.add({ ...marked, episodeId: 31 })])
    await episodes.remove({ ...marked, episodeId: 31 })
    expect(await new FileTranslatedEpisodes(dir).list()).toEqual([marked])
  })

  it('another release chosen for the same episode takes the place of the first', async () => {
    const episodes = new FileTranslatedEpisodes(dir)
    await episodes.add(marked)
    await episodes.add(again)
    expect(await episodes.list()).toEqual([again])
  })

  it('a round that started before another release was chosen does not undo the choice', async () => {
    const episodes = new FileTranslatedEpisodes(dir)
    await episodes.add(again)
    await episodes.update({ ...marked, title: 'old' })
    await episodes.remove(marked)
    expect(await episodes.list()).toEqual([again])
    await episodes.update({ ...again, title: 'new' })
    expect((await episodes.list())[0].title).toBe('new')
  })

  it('an unreadable file is an error, and later changes still run', async () => {
    const path = join(dir, 'episodios-com-traducao.json')
    await writeFile(path, '{"half":')
    const episodes = new FileTranslatedEpisodes(dir)
    await expect(episodes.add(marked)).rejects.toThrow(/Episódios com tradução ilegíveis em .*episodios-com-traducao\.json/)
    await writeFile(path, '{"episodes":[]}')
    await episodes.add(marked)
    expect(await episodes.list()).toEqual([marked])
  })
})
