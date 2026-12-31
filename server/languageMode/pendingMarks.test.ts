// @vitest-environment node
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { FilePendingMarks } from './pendingMarks.js'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'pending-'))
})

describe('FilePendingMarks', () => {
  it('starts empty and survives a restart', async () => {
    const marks = new FilePendingMarks(dir)
    expect(await marks.list()).toEqual([])
    await marks.add(7)
    await marks.add(8)
    await marks.add(7)
    await marks.remove(8)
    await marks.remove(99)
    expect(await new FilePendingMarks(dir).list()).toEqual([7])
  })

  it('changes at the same time do not lose each other', async () => {
    const marks = new FilePendingMarks(dir)
    await marks.add(1)
    await Promise.all([marks.add(2), marks.remove(1), marks.add(3)])
    expect(await marks.list()).toEqual([2, 3])
  })

  it('an unreadable file is an error, and later changes still run', async () => {
    const path = join(dir, 'pending-translation-marks.json')
    await writeFile(path, '{"half":')
    const marks = new FilePendingMarks(dir)
    await expect(marks.list()).rejects.toThrow(/marcações pendentes ilegíveis em .*pending-translation-marks\.json/)
    await expect(marks.add(1)).rejects.toThrow('ilegíveis')
    await writeFile(path, '{"seriesIds":[5]}')
    await marks.add(1)
    expect(await marks.list()).toEqual([5, 1])
  })
})
