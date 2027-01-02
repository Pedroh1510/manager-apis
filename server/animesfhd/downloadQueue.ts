import type { JsonLogger } from '../logger.js'
import { SonarrCommandNotFoundError, SonarrGatewayError, SonarrNotFoundError } from '../sonarr/sonarrGateway.js'
import type { DubbedSourceId } from './dubbedSources.js'
import type { EpisodeJob, ImportStage } from './episodeImport.js'
import { describeRequest, DubbedSiteError, NoDubbedEpisodeError, SiteBlockedError, SiteRefusedError, UnfitVideoError, type FailedRequest } from './siteErrors.js'
import { describeBlock, type SiteLimits } from './siteLimits.js'

/** `unavailable`: no source has the episode dubbed. */
export type EpisodeDownloadState = 'queued' | ImportStage['state'] | 'refused' | 'failed' | 'unavailable'

export interface EpisodeDownloadStatus {
  /** Sonarr's episode id */
  episodeId: number
  state: EpisodeDownloadState
  /** 0-100 while downloading, else null. */
  progress: number | null
  /** Where it comes from, or will be asked first. */
  source: DubbedSourceId
  /** Why it was refused, failed or is not available, in pt-BR. */
  message: string | null
}

export interface SeriesDownloads {
  /** Waiting, running and the ones that ended without a file; an imported episode leaves the list. */
  episodes: EpisodeDownloadStatus[]
  /** Set when a failure of the site or a limit stopped the queue, until someone asks for a download again. */
  stopped: { reason: string; remaining: number } | null
}

/** Every series at once, in the order of the queue. */
export interface ServerDownloads {
  items: (EpisodeDownloadStatus & { seriesId: number })[]
  stoppedSeries: { seriesId: number; reason: string; remaining: number }[]
}

export type RunImport = (job: EpisodeJob, signal: AbortSignal, onStage: (stage: ImportStage) => void) => Promise<void>

export interface DownloadQueueOptions {
  run: RunImport
  logger: JsonLogger
  limits: Record<DubbedSourceId, Pick<SiteLimits, 'readBlock' | 'source'>>
  /** From the end of an episode to the start of the next. Only the tests change it. */
  gapMs?: number
}

export const EPISODE_GAP_MS = 10 * 1000

interface Item extends EpisodeDownloadStatus {
  seriesId: number
  /** Where it starts, whatever `source` becomes: a failure of this one stops it. */
  firstSource: DubbedSourceId
}

/** Errors whose message was written for the screen. */
const SAFE_ERRORS = [DubbedSiteError, SonarrGatewayError, SonarrNotFoundError, SonarrCommandNotFoundError]

function describeFailure(error: unknown): string {
  if (SAFE_ERRORS.some((type) => error instanceof type)) return (error as Error).message
  return `falha no servidor (${(error as NodeJS.ErrnoException | null)?.code ?? 'erro inesperado'})`
}

/** The next episode would get the same answer; a bad file says nothing about the others. */
const isSiteFailure = (error: unknown): error is DubbedSiteError & { request: FailedRequest } => error instanceof DubbedSiteError && error.request !== null && !(error instanceof UnfitVideoError)

const isWaitingOrRunning = ({ state }: Item) => state !== 'refused' && state !== 'failed' && state !== 'unavailable'

const toStatus = ({ episodeId, state, progress, message, source }: Item): EpisodeDownloadStatus => ({ episodeId, state, progress, message, source })

/**
 * Every download of the server, one at a time, in memory: after a restart, asking again for the missing episodes goes
 * on from where it was. The first request that fails stops what starts at that source, and so does a pause or the daily
 * limit, so a site is not asked again and again. The reserve failing stops nothing that starts at FenixFlix.
 * @example new DownloadQueue({ run, logger, limits }).enqueue(7, [113], 'fenixflix')
 */
export class DownloadQueue {
  /** By episode id, in the order they were asked. */
  private items: ReadonlyMap<number, Item> = new Map()
  private stoppedSeries: ReadonlyMap<number, { reason: string; remaining: number }> = new Map()
  private active: { item: Item; stop: AbortController } | null = null

  /** Set while the gap between two episodes runs. */
  private gap: NodeJS.Timeout | null = null
  private lastEnd = Number.NEGATIVE_INFINITY

  constructor(private readonly options: DownloadQueueOptions) {}

  /** What is already waiting or running stays as it is; a refused or failed episode goes to the end of the queue. */
  enqueue(seriesId: number, episodeIds: number[], source: DubbedSourceId): void {
    const isBusy = (id: number) => {
      const item = this.items.get(id)
      return item !== undefined && isWaitingOrRunning(item)
    }
    const asked = episodeIds.filter((id) => !isBusy(id))
    const kept = [...this.items].filter(([id]) => !asked.includes(id))
    const added = asked.map((episodeId): [number, Item] => [episodeId, { seriesId, episodeId, state: 'queued', progress: null, message: null, source, firstSource: source }])
    this.items = new Map([...kept, ...added])
    this.stoppedSeries = new Map([...this.stoppedSeries].filter(([id]) => id !== seriesId))
    this.startNext()
  }

  /** Drops what waits and aborts the running download, unless Sonarr is already importing it. With `source`, only what comes from it. */
  stop(seriesId: number, source?: DubbedSourceId): void {
    const isStopped = (item: Item) => item.seriesId === seriesId && (source === undefined || item.source === source)
    this.dropQueued(isStopped)
    const running = this.active && this.items.get(this.active.item.episodeId)
    if (running && isStopped(running) && running.state !== 'importing') this.active?.stop.abort()
  }

  read(seriesId: number): SeriesDownloads {
    const episodes = [...this.items.values()]
      .filter((item) => item.seriesId === seriesId)
      .map(toStatus)
    return { episodes, stopped: this.stoppedSeries.get(seriesId) ?? null }
  }

  readAll(): ServerDownloads {
    return { items: [...this.items.values()].map((item) => ({ seriesId: item.seriesId, ...toStatus(item) })), stoppedSeries: [...this.stoppedSeries].map(([seriesId, stopped]) => ({ seriesId, ...stopped })) }
  }

  /** Does nothing while an episode runs or the gap after it lasts: both end here again. */
  private startNext(): void {
    if (this.active || this.gap) return
    const next = [...this.items.values()].find(({ state }) => state === 'queued')
    if (!next) return
    const limits = this.options.limits[next.firstSource]
    const block = limits.readBlock()
    if (block) {
      this.stopSource(next.firstSource, describeBlock(limits.source, block))
      return this.startNext()
    }
    const waitMs = this.lastEnd + (this.options.gapMs ?? EPISODE_GAP_MS) - Date.now()
    if (waitMs <= 0) return void this.runItem(next)
    this.gap = setTimeout(() => {
      this.gap = null
      this.startNext()
    }, waitMs)
  }

  /** Never rejects: every failure ends in the episode. */
  private async runItem(item: Item): Promise<void> {
    const { run, logger } = this.options
    const stop = new AbortController()
    this.active = { item, stop }
    this.update(item, { state: 'downloading', progress: 0 })
    try {
      await run({ seriesId: item.seriesId, episodeId: item.episodeId, source: item.firstSource }, stop.signal, (stage) => this.follow(item, stage))
      logger.info('dubbed episode imported', { seriesId: item.seriesId, episodeId: item.episodeId, source: (this.items.get(item.episodeId) ?? item).source })
      this.remove(item.episodeId)
    } catch (error: unknown) {
      if (stop.signal.aborted) this.remove(item.episodeId)
      else this.fail(item, error)
    }
    this.active = null
    this.lastEnd = Date.now()
    this.startNext()
  }

  private follow(item: Item, stage: ImportStage): void {
    if (stage.state !== 'downloading') return this.update(item, { state: stage.state, progress: null })
    this.update(item, { state: stage.state, progress: stage.progress, ...(stage.source && { source: stage.source }) })
  }

  private fail(item: Item, error: unknown): void {
    const message = describeFailure(error)
    if (error instanceof SiteBlockedError) {
      // Blocked between two requests: it was not refused, it was not asked.
      this.update(item, { state: 'queued', progress: null, source: item.firstSource })
      return this.stopSource(error.source, message)
    }
    if (error instanceof NoDubbedEpisodeError) {
      this.options.logger.info('dubbed episode not available', { seriesId: item.seriesId, episodeId: item.episodeId, reason: message })
      return this.update(item, { state: 'unavailable', progress: null, message })
    }
    const isRefused = error instanceof SiteRefusedError
    this.options.logger.error(isRefused ? 'dubbed download refused' : 'dubbed download failed', { seriesId: item.seriesId, episodeId: item.episodeId, reason: message, ...describeRequest(error) })
    this.update(item, { state: isRefused ? 'refused' : 'failed', progress: null, message })
    if (isSiteFailure(error) && error.request.source === item.firstSource) this.stopSource(item.firstSource, message, item.seriesId)
  }

  /** Drops what would start at `source`. `failedSeriesId` is told why even when nothing of it was waiting. */
  private stopSource(source: DubbedSourceId, reason: string, failedSeriesId?: number): void {
    const dropped = this.dropQueued(({ firstSource }) => firstSource === source)
    const seriesIds = new Set([...(failedSeriesId === undefined ? [] : [failedSeriesId]), ...dropped.map(({ seriesId }) => seriesId)])
    const stopped = [...seriesIds].map((id): [number, { reason: string; remaining: number }] => [id, { reason, remaining: dropped.filter(({ seriesId }) => seriesId === id).length }])
    this.stoppedSeries = new Map([...this.stoppedSeries, ...stopped])
  }

  private dropQueued(isDropped: (item: Item) => boolean): Item[] {
    const dropped = [...this.items.values()].filter((item) => item.state === 'queued' && isDropped(item))
    this.items = new Map([...this.items].filter(([, item]) => !dropped.includes(item)))
    return dropped
  }

  private update(item: Item, change: Partial<Omit<Item, 'seriesId' | 'firstSource'>>): void {
    const current = this.items.get(item.episodeId)
    if (current) this.items = new Map([...this.items, [item.episodeId, { ...current, ...change }]])
  }

  private remove(episodeId: number): void {
    this.items = new Map([...this.items].filter(([id]) => id !== episodeId))
  }
}
