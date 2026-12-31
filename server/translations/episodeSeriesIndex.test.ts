// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { LingarrGatewayError } from '../lingarr/lingarrGateway.js'
import { createJsonLogger } from '../logger.js'
import { EpisodeSeriesIndex, INDEX_MAX_AGE_MS, INDEX_RETRY_MS } from './episodeSeriesIndex.js'

function setup(read: () => Promise<Map<number, number>>) {
  const state = { now: 0, reads: 0, logLines: [] as string[] }
  const index = new EpisodeSeriesIndex(() => { state.reads++; return read() }, createJsonLogger((line) => state.logLines.push(line)), () => state.now)
  return { state, index }
}

describe('EpisodeSeriesIndex', () => {
  it('reads the library once while every episode is known', async () => {
    const { state, index } = setup(async () => new Map([[70, 1]]))
    await Promise.all([index.seriesOf([70]), index.seriesOf([70])])
    expect((await index.seriesOf([70])).get(70)).toBe(1)
    expect(state.reads).toBe(1)
    state.now = INDEX_MAX_AGE_MS
    await index.seriesOf([70])
    expect(state.reads).toBe(2)
  })

  it('needs no library without episodes', async () => {
    const { state, index } = setup(async () => new Map())
    await index.seriesOf([])
    expect(state.reads).toBe(0)
  })

  it('an unknown episode reads the library again, but not at every poll', async () => {
    const { state, index } = setup(async () => new Map([[70, 1]]))
    await index.seriesOf([70])
    await index.seriesOf([71])
    expect(state.reads).toBe(1)
    state.now = INDEX_RETRY_MS
    await index.seriesOf([71])
    expect(state.reads).toBe(2)
  })

  it('a failed read keeps what was known and is logged', async () => {
    let isDown = false
    const { state, index } = setup(async () => {
      if (isDown) throw new LingarrGatewayError('timeout')
      return new Map([[70, 1]])
    })
    await index.seriesOf([70])
    isDown = true
    state.now = INDEX_MAX_AGE_MS
    expect((await index.seriesOf([70])).get(70)).toBe(1)
    expect(state.logLines[0]).toContain('timeout')
  })
})
