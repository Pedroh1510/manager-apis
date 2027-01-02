import type { TranslationRequest } from '../lingarr/translationRequests.js'
import { LingarrGatewayError, LingarrShowNotFoundError, type LingarrGateway, type SeriesRef } from '../lingarr/lingarrGateway.js'

/**
 * In-memory gateway for route tests; a series missing from `translated` is not synced yet.
 * @example new FakeLingarrGateway({ translated: { 1: false } })
 */
export class FakeLingarrGateway implements LingarrGateway {
  /** `retry:3`, `cancel:4`, `file:<lingarr episode>:<path>`, `extract:<series>:<sonarr episode>` */
  readonly actions: string[] = []
  readonly writes: { series: SeriesRef; isTranslated: boolean }[] = []

  /** How many times a copy of the series list was asked for. */
  syncs = 0
  /** Runs on each request for a copy, e.g. to make a new series show up. */
  onSync: () => void = () => {}
  /** Runs before each read of a mark, for what changes meanwhile. */
  onIsTranslated: () => Promise<void> = async () => {}

  private translated: Record<number, boolean>

  constructor(private readonly data: { translated?: Record<number, boolean>; failWith?: string; translations?: TranslationRequest[]; episodeSeries?: Record<number, number>; actionError?: Error; translatedLines?: Record<number, number>; linesError?: Error; seriesEpisodes?: Record<number, Record<number, number>>; fileNames?: Record<number, string> } = {}) {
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

  async listSeriesEpisodes(series: SeriesRef): Promise<Map<number, number>> {
    if (this.data.failWith) throw new LingarrGatewayError(this.data.failWith)
    const episodes = this.data.seriesEpisodes?.[series.sonarrId]
    if (!episodes) throw new LingarrShowNotFoundError(series.title)
    return new Map(Object.entries(episodes).map(([sonarrId, id]) => [Number(sonarrId), id]))
  }

  async readEpisodeFileName(_series: SeriesRef, sonarrEpisodeId: number): Promise<string | null> {
    if (this.data.failWith) throw new LingarrGatewayError(this.data.failWith)
    return this.data.fileNames?.[sonarrEpisodeId] ?? null
  }

  async translateFile(episodeId: number, subtitlePath: string): Promise<void> {
    this.act(`file:${episodeId}:${subtitlePath}`)
  }

  async extractAndTranslate(series: SeriesRef, sonarrEpisodeId: number): Promise<void> {
    this.act(`extract:${series.sonarrId}:${sonarrEpisodeId}`)
  }

  private act(action: string): void {
    if (this.data.actionError) throw this.data.actionError
    this.actions.push(action)
  }
}
