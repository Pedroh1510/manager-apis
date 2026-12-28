import { LingarrGatewayError, LingarrShowNotFoundError, type LingarrGateway, type SeriesRef } from '../lingarr/lingarrGateway.js'

/**
 * In-memory gateway for route tests; a series missing from `translated` is not synced yet.
 * @example new FakeLingarrGateway({ translated: { 1: false } })
 */
export class FakeLingarrGateway implements LingarrGateway {
  readonly writes: { series: SeriesRef; isTranslated: boolean }[] = []

  constructor(private readonly data: { translated?: Record<number, boolean>; failWith?: string } = {}) {}

  async isTranslated(series: SeriesRef): Promise<boolean> {
    if (this.data.failWith) throw new LingarrGatewayError(this.data.failWith)
    const isTranslated = this.data.translated?.[series.sonarrId]
    if (isTranslated === undefined) throw new LingarrShowNotFoundError(series.title)
    return isTranslated
  }

  async setTranslated(series: SeriesRef, isTranslated: boolean): Promise<void> {
    await this.isTranslated(series)
    this.writes.push({ series, isTranslated })
  }
}
