import type { JsonLogger } from '../logger.js'
import { SonarrCommandNotFoundError, SonarrGatewayError, SonarrNotFoundError } from '../sonarr/sonarrGateway.js'
import { AnimesFhdError, AnimesFhdRefusedError } from './animesFhdErrors.js'
import type { EpisodeJob, ImportStage } from './episodeImport.js'

export type EpisodeDownloadState = 'queued' | ImportStage['state'] | 'refused' | 'failed'

export interface EpisodeDownloadStatus {
  /** Sonarr's episode id */
  episodeId: number
  state: EpisodeDownloadState
  /** 0-100 while downloading, else null. */
  progress: number | null
  /** Why it was refused or failed, in pt-BR. */
  message: string | null
}

export interface SeriesDownloads {
  /** Waiting, running, refused and failed; an imported episode leaves the list. */
  episodes: EpisodeDownloadStatus[]
  /** Set when a refusal stopped the queue, until someone asks for a download again. */
  stopped: { reason: string; remaining: number } | null
}

export type RunImport = (job: EpisodeJob, signal: AbortSignal, onStage: (stage: ImportStage) => void) => Promise<void>

interface Item extends EpisodeDownloadStatus {
  seriesId: number
}

/** Errors whose message was written for the screen. */
const SAFE_ERRORS = [AnimesFhdError, SonarrGatewayError, SonarrNotFoundError, SonarrCommandNotFoundError]

function describeFailure(error: unknown): string {
  if (SAFE_ERRORS.some((type) => error instanceof type)) return (error as Error).message
  return `falha no servidor (${(error as NodeJS.ErrnoException | null)?.code ?? 'erro inesperado'})`
}

const isWaitingOrRunning = ({ state }: Item) => state !== 'refused' && state !== 'failed'

/**
 * Every download of the server, one at a time, in memory: after a restart, asking again for the missing episodes goes
 * on from where it was. The first refusal stops the whole queue, so the site is not asked again and again.
 * @example new DownloadQueue((job, signal, onStage) => importEpisode(deps, job, signal, onStage), logger).enqueue(7, [113])
 */
export class DownloadQueue {
  /** By episode id, in the order they were asked. */
  private items: ReadonlyMap<number, Item> = new Map()
  private stoppedSeries: ReadonlyMap<number, { reason: string; remaining: number }> = new Map()
  private active: { item: Item; stop: AbortController } | null = null

  constructor(private readonly run: RunImport, private readonly logger: JsonLogger) {}

  /** What is already waiting or running stays as it is; a refused or failed episode goes to the end of the queue. */
  enqueue(seriesId: number, episodeIds: number[]): void {
    const isBusy = (id: number) => {
      const item = this.items.get(id)
      return item !== undefined && isWaitingOrRunning(item)
    }
    const asked = episodeIds.filter((id) => !isBusy(id))
    const kept = [...this.items].filter(([id]) => !asked.includes(id))
    const added = asked.map((episodeId): [number, Item] => [episodeId, { seriesId, episodeId, state: 'queued', progress: null, message: null }])
    this.items = new Map([...kept, ...added])
    this.stoppedSeries = new Map([...this.stoppedSeries].filter(([id]) => id !== seriesId))
    if (!this.active) void this.runNext()
  }

  /** Drops what waits and aborts the running download, unless Sonarr is already importing it. */
  stop(seriesId: number): void {
    this.dropQueued((item) => item.seriesId === seriesId)
    if (this.active?.item.seriesId !== seriesId) return
    if (this.items.get(this.active.item.episodeId)?.state !== 'importing') this.active.stop.abort()
  }

  read(seriesId: number): SeriesDownloads {
    const episodes = [...this.items.values()]
      .filter((item) => item.seriesId === seriesId)
      .map(({ episodeId, state, progress, message }) => ({ episodeId, state, progress, message }))
    return { episodes, stopped: this.stoppedSeries.get(seriesId) ?? null }
  }

  /** Never rejects: every failure ends in the episode. */
  private async runNext(): Promise<void> {
    const next = [...this.items.values()].find(({ state }) => state === 'queued')
    if (!next) {
      this.active = null
      return
    }
    const stop = new AbortController()
    this.active = { item: next, stop }
    this.update(next, { state: 'downloading', progress: 0 })
    try {
      await this.run(next, stop.signal, (stage) => this.update(next, { state: stage.state, progress: stage.state === 'downloading' ? stage.progress : null }))
      this.logger.info('animesfhd episode imported', { seriesId: next.seriesId, episodeId: next.episodeId })
      this.remove(next.episodeId)
    } catch (error: unknown) {
      if (stop.signal.aborted) this.remove(next.episodeId)
      else this.fail(next, error)
    }
    return this.runNext()
  }

  private fail(item: Item, error: unknown): void {
    const isRefused = error instanceof AnimesFhdRefusedError
    const message = describeFailure(error)
    this.logger.error(isRefused ? 'animesfhd download refused' : 'animesfhd download failed', { seriesId: item.seriesId, episodeId: item.episodeId, reason: message })
    this.update(item, { state: isRefused ? 'refused' : 'failed', progress: null, message })
    if (isRefused) this.stopAll(item.seriesId, message)
  }

  private stopAll(refusedSeriesId: number, reason: string): void {
    const dropped = this.dropQueued(() => true)
    const seriesIds = new Set([refusedSeriesId, ...dropped.map(({ seriesId }) => seriesId)])
    const stopped = [...seriesIds].map((id): [number, { reason: string; remaining: number }] => [id, { reason, remaining: dropped.filter(({ seriesId }) => seriesId === id).length }])
    this.stoppedSeries = new Map([...this.stoppedSeries, ...stopped])
  }

  private dropQueued(isDropped: (item: Item) => boolean): Item[] {
    const dropped = [...this.items.values()].filter((item) => item.state === 'queued' && isDropped(item))
    this.items = new Map([...this.items].filter(([, item]) => !dropped.includes(item)))
    return dropped
  }

  private update(item: Item, change: Partial<EpisodeDownloadStatus>): void {
    const current = this.items.get(item.episodeId)
    if (current) this.items = new Map([...this.items, [item.episodeId, { ...current, ...change }]])
  }

  private remove(episodeId: number): void {
    this.items = new Map([...this.items].filter(([id]) => id !== episodeId))
  }
}
