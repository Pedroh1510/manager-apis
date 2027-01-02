import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { JsonLogger } from '../logger.js'
import { writeJsonFile } from '../writeJsonFile.js'
import type { DubbedSource } from './dubbedSources.js'
import { SiteBlockedError, type SiteStep } from './siteErrors.js'

/** Why nothing is downloaded from a source now, and until when. */
export interface SiteBlock {
  reason: 'refused' | 'dailyLimit'
  /** ISO date */
  until: string
  /** The addon itself refused, so the search and the episode list wait too. */
  blocksSearch: boolean
}

/** Videos asked today (Brasília), out of how many. */
export interface DailyUse {
  used: number
  limit: number
}

export interface SiteLimitsOptions {
  logger: JsonLogger
  /** Only the tests change it. */
  now?: () => number
  /** 0 to 1, like Math.random. Only the tests change it. */
  random?: () => number
}

/** What a restart must not forget. */
interface LimitsRecord {
  /** Epoch in ms; 0 when nothing was refused. */
  pausedUntil: number
  isAddonPaused: boolean
  /** Refusals in a row, since the last video that was served. */
  refusals: number
  /** Day of `downloads` in Brasília, YYYY-MM-DD. */
  day: string
  downloads: number
}

const HOUR_MS = 60 * 60 * 1000
const MIN_PAUSE_MS = HOUR_MS
/** By refusals in a row; the last one repeats. */
const GROWING_PAUSES_MS = [MIN_PAUSE_MS, 3 * HOUR_MS, 12 * HOUR_MS]
/** The variation only adds time. */
const MAX_VARIATION = 0.1
export const MAX_DAILY_DOWNLOADS = 50
/** Brasília has had no daylight saving time since 2019. */
const BRASILIA_OFFSET_MS = -3 * HOUR_MS
const DAY_MS = 24 * HOUR_MS
const EMPTY: LimitsRecord = { pausedUntil: 0, isAddonPaused: false, refusals: 0, day: '', downloads: 0 }

const dayOf = (time: number) => new Date(time + BRASILIA_OFFSET_MS).toISOString().slice(0, 10)
const endOfDay = (time: number) => (Math.floor((time + BRASILIA_OFFSET_MS) / DAY_MS) + 1) * DAY_MS - BRASILIA_OFFSET_MS
const isSearchStep = (step: SiteStep) => step === 'catalogo' || step === 'episodios'

const timeZone = 'America/Sao_Paulo'
const CLOCK = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone })
const DAY = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone })

/** @example describeBlock(ANIMESFHD, block) // 'AnimesFHD recusou; tente depois de 14:55' */
export function describeBlock({ name }: DubbedSource, { reason, until }: SiteBlock, now = Date.now()): string {
  if (reason === 'dailyLimit') return `Teto diário do ${name} atingido`
  const end = Date.parse(until)
  return `${name} recusou; tente depois de ${CLOCK.format(end)}${dayOf(end) === dayOf(now) ? '' : ` de ${DAY.format(end)}`}`
}

function parseRecord(text: string): LimitsRecord {
  // nosemgrep: own-unvalidated-json-parse — every field is checked below
  const { pausedUntil, isAddonPaused, refusals, day, downloads } = JSON.parse(text) as { [Key in keyof LimitsRecord]?: unknown }
  const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
  if (isCount(pausedUntil) && typeof isAddonPaused === 'boolean' && isCount(refusals) && typeof day === 'string' && isCount(downloads)) return { pausedUntil, isAddonPaused, refusals, day, downloads }
  throw new Error('campos ausentes ou inválidos')
}

/**
 * When one source may be asked, for the whole server: the pause after a refusal and the downloads of the day. Kept in
 * DATA_DIR, so a deploy does not let everything through.
 * @example const limits = await SiteLimits.open(ANIMESFHD, '/app/data', { logger }); limits.assertOpen('link')
 */
export class SiteLimits {
  private lastSave: Promise<void> = Promise.resolve()

  private constructor(readonly source: DubbedSource, private readonly path: string, private record: LimitsRecord, private readonly options: Required<SiteLimitsOptions>) {}

  /** Never rejects: with a record it cannot read, it starts paused, since guessing "free" could ask a site that refused. */
  static async open(source: DubbedSource, dataDir: string, { logger, now = Date.now, random = Math.random }: SiteLimitsOptions): Promise<SiteLimits> {
    const path = join(dataDir, source.limitsFile)
    const create = (record: LimitsRecord) => new SiteLimits(source, path, record, { logger, now, random })
    try {
      return create(parseRecord(await readFile(path, 'utf8')))
    } catch (error: unknown) {
      const { code, message } = error as NodeJS.ErrnoException
      if (code === 'ENOENT') return create(EMPTY)
      logger.error('dubbed source limits unreadable', { source: source.id, path, reason: message })
      return create({ ...EMPTY, pausedUntil: now() + MIN_PAUSE_MS, isAddonPaused: true, refusals: 1 })
    }
  }

  /** Null when downloads are free. */
  readBlock(): SiteBlock | null {
    const now = this.options.now()
    const { pausedUntil, isAddonPaused } = this.record
    if (pausedUntil > now) return { reason: 'refused', until: new Date(pausedUntil).toISOString(), blocksSearch: isAddonPaused }
    if (this.readDaily().used >= MAX_DAILY_DOWNLOADS) return { reason: 'dailyLimit', until: new Date(endOfDay(now)).toISOString(), blocksSearch: false }
    return null
  }

  readDaily(): DailyUse {
    const { day, downloads } = this.record
    return { used: day === dayOf(this.options.now()) ? downloads : 0, limit: MAX_DAILY_DOWNLOADS }
  }

  /** Throws SiteBlockedError when a request of this step must not go out now. */
  assertOpen(step: SiteStep): void {
    const block = this.readBlock()
    if (!block || (isSearchStep(step) && !block.blocksSearch)) return
    throw new SiteBlockedError(this.source.id, describeBlock(this.source, block, this.options.now()))
  }

  /** Starts the pause. One more refusal while already paused was in flight with the first: it does not raise the level. */
  refused(step: SiteStep, retryAfterMs: number | null): Promise<void> {
    const now = this.options.now()
    const { pausedUntil, isAddonPaused, refusals: before } = this.record
    const isPaused = pausedUntil > now
    const refusals = isPaused ? before : before + 1
    const growing = GROWING_PAUSES_MS[Math.min(refusals, GROWING_PAUSES_MS.length) - 1] * (1 + this.options.random() * MAX_VARIATION)
    const pauseMs = Math.ceil(retryAfterMs === null ? growing : Math.max(retryAfterMs, MIN_PAUSE_MS))
    return this.save({ pausedUntil: Math.max(pausedUntil, now + pauseMs), isAddonPaused: step !== 'video' || (isPaused && isAddonPaused), refusals })
  }

  /** The site served a whole video: the next refusal is the first again. */
  async videoServed(): Promise<void> {
    if (this.record.refusals > 0 && this.record.pausedUntil <= this.options.now()) await this.save({ refusals: 0 })
  }

  /** Called before the video is asked, so one that fails or dies midway counts too. */
  countDownload(): Promise<void> {
    return this.save({ day: dayOf(this.options.now()), downloads: this.readDaily().used + 1 })
  }

  /** In memory at once; the file follows, one write at a time. A failed write is logged: the limit still holds here. */
  private save(change: Partial<LimitsRecord>): Promise<void> {
    this.record = { ...this.record, ...change }
    const { record } = this
    this.lastSave = this.lastSave
      .then(() => writeJsonFile(this.path, record))
      .catch((error: unknown) => this.options.logger.error('dubbed source limits not saved', { source: this.source.id, path: this.path, reason: (error as Error).message }))
    return this.lastSave
  }
}
