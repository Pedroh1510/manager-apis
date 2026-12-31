export interface RepeatOptions {
  firstDelayMs: number
  intervalMs: number
}

/**
 * Runs a task again and again, never two at once: the interval counts from the end of each run. Returns the stop function.
 * The task must not reject.
 * @example const stop = repeatEvery(() => check.run(), { firstDelayMs: 60_000, intervalMs: 30 * 60_000 })
 */
export function repeatEvery(task: () => Promise<void>, { firstDelayMs, intervalMs }: RepeatOptions): () => void {
  let isStopped = false
  let timer = setTimeout(() => void runOnce(), firstDelayMs)
  async function runOnce(): Promise<void> {
    await task()
    if (!isStopped) timer = setTimeout(() => void runOnce(), intervalMs)
  }
  return () => {
    isStopped = true
    clearTimeout(timer)
  }
}
