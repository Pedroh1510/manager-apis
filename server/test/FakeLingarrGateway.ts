import type { TranslationRequest } from '../lingarr/translationRequests.js'
import { LingarrGatewayError, LingarrShowNotFoundError, type LingarrGateway, type SeriesRef } from '../lingarr/lingarrGateway.js'

/**
 * In-memory gateway for route tests; a series missing from `translated` is not synced yet.
 * @example new FakeLingarrGateway({ translated: { 1: false } })
 */
export class FakeLingarrGateway implements LingarrGateway {
  /** `retry:3`, `cancel:4` */
  readonly actions: string[] = []
  readonly writes: { series: SeriesRef; isTranslated: boolean }[] = []

  /** How many times a copy of the series list was asked for. */
  syncs = 0
  /** Runs on each request for a copy, e.g. to make a new series show up. */
  onSync: () => void = () => {}
  /** Runs before each read of a mark, for what changes meanwhile. */
  onIsTranslated: () => Promise<void> = async () => {}

  private translated: Record<number, boolean>

  constructor(private readonly data: { translated?: Record<number, boolean>; failWith?: string; translations?: TranslationRequest[]; episodeSeries?: Record<number, number>; actionError?: Error; translatedLines?: Record<number, number>; linesError?: Error } = {}) {
    this.translated = data.translated ?? {}
  }

  /** Lingarr has just copied this series from Sonarr, not marked. */
  addShow(sonarrId: number): void {
    this.translated = { ...this.translated, [sonarrId]: false }
  }

  async syncShows(): Promise<void> {
    if (this.data.failWith) throw new LingarrGatewayError(this.data.failWith)
    this.syncs += 1
    this.onSync()
  }

  async isTranslated(series: SeriesRef): Promise<boolean> {
    await this.onIsTranslated()
    if (this.data.failWith) throw new LingarrGatewayError(this.data.failWith)
    const isTranslated = this.translated[series.sonarrId]
    if (isTranslated === undefined) throw new LingarrShowNotFoundError(series.title)
    return isTranslated
  }

  async setTranslated(series: SeriesRef, isTranslated: boolean): Promise<void> {
    await this.isTranslated(series)
    this.writes.push({ series, isTranslated })
    this.translated = { ...this.translated, [series.sonarrId]: isTranslated }
  }

  async listTranslations(): Promise<TranslationRequest[]> {
    if (this.data.failWith) throw new LingarrGatewayError(this.data.failWith)
    return this.data.translations ?? []
  }

  async listEpisodeSeries(): Promise<Map<number, number>> {
    return new Map(Object.entries(this.data.episodeSeries ?? {}).map(([episodeId, seriesId]) => [Number(episodeId), seriesId]))
  }

  async countTranslatedLines(id: number): Promise<number> {
    if (this.data.linesError) throw this.data.linesError
    return this.data.translatedLines?.[id] ?? 0
  }

  async retryTranslation(id: number): Promise<void> {
    this.act(`retry:${id}`)
  }

  async cancelTranslation(id: number): Promise<void> {
    this.act(`cancel:${id}`)
  }

  private act(action: string): void {
    if (this.data.actionError) throw this.data.actionError
    this.actions.push(action)
  }
}
