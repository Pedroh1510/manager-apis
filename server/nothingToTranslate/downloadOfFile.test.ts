// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { RawHistoryRecord } from './importedFilesGateway.js'
import { findDownloadOfFile } from './downloadOfFile.js'

const FILE = { id: 900, path: '/tv/Chuhai Lips/S01E03.mkv', episodeIds: [30] }
const record = (overrides: Partial<RawHistoryRecord>): RawHistoryRecord => ({ id: 1, episodeId: 30, eventType: 'grabbed', sourceTitle: 'OV', downloadId: 'HASH', data: {}, ...overrides })
const grab = record({ id: 10, data: { guid: 'g1', torrentInfoHash: 'HASH' } })
const imported = record({ id: 11, eventType: 'downloadFolderImported', data: { fileId: '900', importedPath: FILE.path } })

describe('findDownloadOfFile', () => {
  it('links the file to the grab through its import', () => {
    const newerGrab = record({ id: 12, downloadId: 'NEW', sourceTitle: 'pt-BR' })
    expect(findDownloadOfFile([newerGrab, imported, grab], FILE)).toEqual({
      kind: 'found', grabId: 10, release: { title: 'OV', guid: 'g1', infoHash: 'HASH' },
    })
  })

  it('accepts an import recorded without the file id', () => {
    const byPath = record({ id: 11, eventType: 'downloadFolderImported', data: { importedPath: FILE.path } })
    expect(findDownloadOfFile([byPath, grab], FILE).kind).toBe('found')
  })

  it('uses the download id as the hash when the grab has none', () => {
    expect(findDownloadOfFile([imported, record({ id: 10 })], FILE)).toMatchObject({ release: { guid: null, infoHash: 'HASH' } })
  })

  it.each([
    ['no history at all', []],
    ['no import of this file', [grab, record({ id: 11, eventType: 'downloadFolderImported', data: { fileId: '1', importedPath: '/other.mkv' } })]],
    ['an import without a download id', [grab, { ...imported, downloadId: undefined }]],
    ['no grab of that download', [imported]],
  ])('%s means the grab is unknown', (_name, history) => {
    expect(findDownloadOfFile(history, FILE)).toEqual({ kind: 'unknown' })
  })

  it('a download already marked as failed is told apart', () => {
    expect(findDownloadOfFile([record({ id: 12, eventType: 'downloadFailed' }), imported, grab], FILE)).toEqual({ kind: 'already_failed' })
  })

  it('a download with episodes outside the file is told apart', () => {
    const pack = record({ id: 9, episodeId: 31 })
    expect(findDownloadOfFile([imported, grab, pack], FILE)).toEqual({ kind: 'season_pack' })
    expect(findDownloadOfFile([imported, grab, pack], { ...FILE, episodeIds: [30, 31] }).kind).toBe('found')
  })
})
