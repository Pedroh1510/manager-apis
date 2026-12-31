// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { repeatEvery } from './repeatEvery.js'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('repeatEvery', () => {
  it('waits, runs, and counts the interval from the end of each run', async () => {
    const starts: number[] = []
    const begin = Date.now()
    const stop = repeatEvery(async () => {
      starts.push(Date.now() - begin)
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }, { firstDelayMs: 100, intervalMs: 1000 })
    await vi.advanceTimersByTimeAsync(12_200)
    stop()
    expect(starts).toEqual([100, 6100, 12_100])
  })

  it('stops, also in the middle of a run', async () => {
    let runs = 0
    const stop = repeatEvery(async () => {
      runs += 1
      await new Promise((resolve) => setTimeout(resolve, 50))
    }, { firstDelayMs: 100, intervalMs: 100 })
    await vi.advanceTimersByTimeAsync(120)
    stop()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(runs).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})
