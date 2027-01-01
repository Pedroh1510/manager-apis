// @vitest-environment node
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { FileIgnoredPendencies } from './ignoredPendencies.js'

let dir: string
let lines: string[]

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ignored-'))
  lines = []
})

const open = () => new FileIgnoredPendencies(dir, createJsonLogger((line) => lines.push(line)))

describe('FileIgnoredPendencies', () => {
  it('starts empty without a log line, and survives a restart', async () => {
    const ignored = open()
    expect(await ignored.read()).toEqual([])
    await ignored.setIgnored('a', true)
    await ignored.setIgnored('b', true)
    await ignored.setIgnored('a', true)
    await ignored.setIgnored('b', false)
    await ignored.setIgnored('never ignored', false)
    expect(await open().read()).toEqual(['a'])
    expect(JSON.parse(await readFile(join(dir, 'pendencias-ignoradas.json'), 'utf8'))).toEqual({ keys: ['a'] })
    expect(await readdir(dir)).toEqual(['pendencias-ignoradas.json'])
    expect(lines).toEqual([])
  })

  it('changes at the same time do not lose each other', async () => {
    const ignored = open()
    await Promise.all([ignored.setIgnored('a', true), ignored.setIgnored('b', true), ignored.setIgnored('a', false)])
    expect(await ignored.read()).toEqual(['b'])
  })

  it('a corrupt file counts as empty, is logged, and can be written again', async () => {
    for (const content of ['{"half":', '{"keys":5}', 'null']) {
      await writeFile(join(dir, 'pendencias-ignoradas.json'), content)
      lines = []
      expect(await open().read(), content).toEqual([])
      expect(JSON.parse(lines[0])).toMatchObject({ level: 'error', msg: 'ignored pendencies unreadable' })
    }
    await open().setIgnored('a', true)
    expect(await open().read()).toEqual(['a'])
  })

  it('a failed write rejects, and later changes still run', async () => {
    const ignored = open()
    const inTheWay = join(dir, 'pendencias-ignoradas.json.partial')
    await mkdir(inTheWay)
    await expect(ignored.setIgnored('a', true)).rejects.toThrow('EISDIR')
    await rm(inTheWay, { recursive: true })
    await ignored.setIgnored('b', true)
    expect(await ignored.read()).toEqual(['b'])
  })
})
