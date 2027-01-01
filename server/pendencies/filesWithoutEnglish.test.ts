// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { FakeImportedFilesGateway } from '../test/FakeImportedFilesGateway.js'
import { findFilesWithoutEnglish } from './filesWithoutEnglish.js'

const file = (id: number, overrides: object = {}) => ({
  id, seriesId: 217, seriesTitle: 'Chuhai Lips', path: `/tv/S01E0${id}.mkv`, release: 'x', subtitles: ['por'], episodes: [], monitored: true, importedAt: '2026-01-01T12:00:00Z', ...overrides,
})
const kept = (fileId: number, seriesId = 217) => ({ fileId, seriesId })

describe('findFilesWithoutEnglish', () => {
  it('keeps the files still there without English, however old', async () => {
    const files = new FakeImportedFilesGateway({ files: [file(3), file(4)] })
    expect(await findFilesWithoutEnglish(files, [kept(3), kept(9)])).toEqual(new Set([3]))
  })

  it('leaves out a file that got English inside or beside it', async () => {
    const files = new FakeImportedFilesGateway({ files: [file(3, { subtitles: ['eng'] }), file(4), file(5)], subtitlesBeside: ['S01E04.en.srt'] })
    expect(await findFilesWithoutEnglish(files, [kept(3), kept(4), kept(5)])).toEqual(new Set([5]))
  })

  it('reads each series once, and nothing without entries', async () => {
    const files = new FakeImportedFilesGateway({ files: [file(3), file(4), file(5, { seriesId: 8 })] })
    expect(await findFilesWithoutEnglish(files, [kept(3), kept(4), kept(5, 8)])).toEqual(new Set([3, 4, 5]))
    expect(files.reads.filter((read) => read.startsWith('listFilesSince'))).toEqual(['listFilesSince:217', 'listFilesSince:8'])
    const idle = new FakeImportedFilesGateway()
    expect(await findFilesWithoutEnglish(idle, [])).toEqual(new Set())
    expect(idle.reads).toEqual([])
  })
})
