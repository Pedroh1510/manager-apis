// @vitest-environment node
import { mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { FileHandledImports, type HandledImport } from './handledImports.js'

const entry: HandledImport = {
  fileId: 900, seriesId: 217, episodeIds: [30], title: 'Chuhai Lips - S01E03', release: 'OV', action: 'kept',
  reason: 'Nenhum outro lançamento aprovado', checkedAt: '2026-12-31T12:00:00Z', attempts: 1, isFinal: true, grabId: null,
}
let dir: string

beforeEach(async () => {
  dir = join(await mkdtemp(join(tmpdir(), 'handled-')), 'data')
})

describe('FileHandledImports', () => {
  it('starts empty and survives a restart', async () => {
    expect(await new FileHandledImports(dir).read()).toEqual([])
    await new FileHandledImports(dir).save([entry])
    expect(await new FileHandledImports(dir).read()).toEqual([entry])
    expect(await readdir(dir)).toEqual(['nothing-to-translate.json'])
  })

  it('an unreadable record is an error, never an empty one', async () => {
    const imports = new FileHandledImports(dir)
    await imports.save([entry])
    for (const content of ['{"half":', '{}']) {
      await writeFile(join(dir, 'nothing-to-translate.json'), content)
      await expect(imports.read()).rejects.toThrow(/registro de "Sem legenda para traduzir" ilegível em .*nothing-to-translate\.json/)
    }
  })
})
