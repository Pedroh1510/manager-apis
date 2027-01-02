// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RequestPace } from './requestPace.js'

const MINUTE = 60_000
beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

/** Asks `count` times at once and tells who has gone through, in order. */
function askMany(pace: RequestPace, count: number): number[] {
  const passed: number[] = []
  for (let index = 1; index <= count; index += 1) void pace.wait().then(() => passed.push(index))
  return passed
}

describe('RequestPace', () => {
  it('lets 6 through per minute; the others wait their turn, in order, and none fails', async () => {
    const passed = askMany(new RequestPace(6, MINUTE), 14)
    await vi.advanceTimersByTimeAsync(0)
    expect(passed).toEqual([1, 2, 3, 4, 5, 6])
    await vi.advanceTimersByTimeAsync(MINUTE - 1)
    expect(passed).toHaveLength(6)
    await vi.advanceTimersByTimeAsync(1)
    expect(passed).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    await vi.advanceTimersByTimeAsync(MINUTE)
    expect(passed).toHaveLength(14)
  })

  it('counts any 60 seconds, not the minutes of the clock', async () => {
    const pace = new RequestPace(2, MINUTE)
    await pace.wait()
    await vi.advanceTimersByTimeAsync(50_000)
    await pace.wait()
    const passed = askMany(pace, 2)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(passed).toEqual([1])
    await vi.advanceTimersByTimeAsync(49_999)
    expect(passed).toEqual([1])
    await vi.advanceTimersByTimeAsync(1)
    expect(passed).toEqual([1, 2])
  })

  it('one that gives up leaves at once and takes no turn', async () => {
    const pace = new RequestPace(1, MINUTE)
    await pace.wait()
    const stop = new AbortController()
    const givenUp = pace.wait(stop.signal).catch((error: unknown) => error)
    const passed = askMany(pace, 1)
    stop.abort(new Error('parado'))
    expect(await givenUp).toEqual(new Error('parado'))
    await vi.advanceTimersByTimeAsync(MINUTE)
    expect(passed).toEqual([1])
  })
})
