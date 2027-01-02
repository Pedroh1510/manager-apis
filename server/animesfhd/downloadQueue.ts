import type { JsonLogger } from '../logger.js'
import { SonarrCommandNotFoundError, SonarrGatewayError, SonarrNotFoundError } from '../sonarr/sonarrGateway.js'
import { AnimesFhdError, AnimesFhdRefusedError, describeRequest, SiteBlockedError, UnfitVideoError } from './animesFhdErrors.js'
import type { EpisodeJob, ImportStage } from './episodeImport.js'
import { describeBlock, type SiteLimits } from './siteLimits.js'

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
  limits: Pick<SiteLimits, 'readBlock'>
  /** From the end of an episode to the start of the next. Only the tests change it. */
  gapMs?: number
}

export const EPISODE_GAP_MS = 10 * 1000

interface Item extends EpisodeDownloadStatus {
  seriesId: number
}

/** Errors whose message was written for the screen. */
const SAFE_ERRORS = [AnimesFhdError, SonarrGatewayError, SonarrNotFoundError, SonarrCommandNotFoundError]

function describeFailure(error: unknown): string {
  if (SAFE_ERRORS.some((type) => error instanceof type)) return (error as Error).message
  return `falha no servidor (${(error as NodeJS.ErrnoException | null)?.code ?? 'erro inesperado'})`
}

/** The next episode would get the same answer; a bad file says nothing about the others. */
const isSiteFailure = (error: unknown) => error instanceof AnimesFhdError && error.request !== null && !(error instanceof UnfitVideoError)

const isWaitingOrRunning = ({ state }: Item) => state !== 'refused' && state !== 'failed'

/**
 * Every download of the server, one at a time, in memory: after a restart, asking again for the missing episodes goes
 * on from where it was. The first request that fails stops the whole queue, and so does a pause or the daily limit, so the
 * site is not asked again and again.
 * @example new DownloadQueue({ run, logger, limits }).enqueue(7, [113])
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
    this.startNext()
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

  readAll(): ServerDownloads {
    return { items: [...this.items.values()], stoppedSeries: [...this.stoppedSeries].map(([seriesId, stopped]) => ({ seriesId, ...stopped })) }
  }

  /** Does nothing while an episode runs or the gap after it lasts: both end here again. */
  private startNext(): void {
    if (this.active || this.gap) return
    const next = [...this.items.values()].find(({ state }) => state === 'queued')
    if (!next) return
    const block = this.options.limits.readBlock()
    if (block) return this.stopAll(describeBlock(block))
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
      await run(item, stop.signal, (stage) => this.update(item, { state: stage.state, progress: stage.state === 'downloading' ? stage.progress : null }))
      logger.info('animesfhd episode imported', { seriesId: item.seriesId, episodeId: item.episodeId })
      this.remove(item.episodeId)
    } catch (error: unknown) {
      if (stop.signal.aborted) this.remove(item.episodeId)
      else this.fail(item, error)
    }
    this.active = null
    this.lastEnd = Date.now()
    this.startNext()
  }

  private fail(item: Item, error: unknown): void {
    const message = describeFailure(error)
    if (error instanceof SiteBlockedError) {
      // Blocked between two requests: it was not refused, it was not asked.
      this.update(item, { state: 'queued', progress: null })
      return this.stopAll(message)
    }
    const isRefused = error instanceof AnimesFhdRefusedError
    this.options.logger.error(isRefused ? 'animesfhd download refused' : 'animesfhd download failed', { seriesId: item.seriesId, episodeId: item.episodeId, reason: message, ...describeRequest(error) })
    this.update(item, { state: isRefused ? 'refused' : 'failed', progress: null, message })
    if (isSiteFailure(error)) this.stopAll(message, item.seriesId)
  }

  /** `failedSeriesId` is told why even when nothing of it was waiting. */
  private stopAll(reason: string, failedSeriesId?: number): void {
    const dropped = this.dropQueued(() => true)
    const seriesIds = new Set([...(failedSeriesId === undefined ? [] : [failedSeriesId]), ...dropped.map(({ seriesId }) => seriesId)])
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
