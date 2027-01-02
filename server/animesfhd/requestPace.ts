/**
 * At most `max` requests in any window of `windowMs`. One over the limit waits for its turn, in order, and never fails.
 * @example const pace = new RequestPace(6, 60_000); await pace.wait(signal)
 */
export class RequestPace {
  /** When each request of the last window went through. */
  private granted: readonly number[] = []
  private lastTurn: Promise<void> = Promise.resolve()

  constructor(private readonly max: number, private readonly windowMs: number) {}

  /** Rejects only when `signal` aborts, with its reason; whoever gives up takes no turn. */
  wait(signal?: AbortSignal): Promise<void> {
    const turn = this.lastTurn.then(() => this.takeTurn(signal))
    this.lastTurn = turn.catch(() => {})
    if (!signal) return turn
    return new Promise((resolve, reject) => {
      const giveUp = () => reject(signal.reason as Error)
      signal.addEventListener('abort', giveUp, { once: true })
      turn.then(resolve, reject).finally(() => signal.removeEventListener('abort', giveUp))
    })
  }

  private async takeTurn(signal?: AbortSignal): Promise<void> {
    const waitMs = this.granted.length < this.max ? 0 : this.granted[0] + this.windowMs - Date.now()
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs))
    signal?.throwIfAborted()
    this.granted = [...this.granted, Date.now()].slice(-this.max)
  }
}
