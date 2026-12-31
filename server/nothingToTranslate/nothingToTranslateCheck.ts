import { listTranslatedModeSeries } from '../languageMode/translatedSeries.js'
import type { JsonLogger } from '../logger.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { finishReplacement, replaceFile } from './fileReplacement.js'
import type { HandledImport, HandledImports } from './handledImports.js'
import type { ImportedFile, ImportedFilesGateway } from './importedFilesGateway.js'
import { judgeImport, type ImportVerdict } from './importVerdict.js'

export interface NothingToTranslateDeps {
  sonarr: SonarrGateway
  files: ImportedFilesGateway
  handled: HandledImports
  logger: JsonLogger
  now?: () => Date
}

const DAY_MS = 24 * 60 * 60 * 1000
const RECORD_MAX_AGE_MS = 30 * DAY_MS
/** A search asks every indexer live, so a failing one is not repeated for a whole day. */
const MAX_ATTEMPTS = 3

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/**
 * One round over the files imported in the last 24h by the series in the "Legenda EN + tradução" mode: a file without an
 * English subtitle is replaced when Sonarr approves another release, and kept otherwise. Rounds must not overlap.
 * @example await new NothingToTranslateCheck({ sonarr, files, handled, logger }).run()
 */
export class NothingToTranslateCheck {
  private readonly now: () => Date

  constructor(private readonly deps: NothingToTranslateDeps) {
    this.now = deps.now ?? (() => new Date())
  }

  /** Never rejects: it runs with nobody waiting for it. */
  async run(): Promise<void> {
    const { logger, sonarr } = this.deps
    try {
      await this.dropOldRecords()
      await this.resumeHalfDone()
      const seriesIds = await listTranslatedModeSeries(sonarr)
      let files = 0
      for (const seriesId of seriesIds) files += await this.checkSeries(seriesId)
      logger.info('nothing to translate round', { series: seriesIds.size, files })
    } catch (error: unknown) {
      logger.error('nothing to translate round failed', { reason: messageOf(error) })
    }
  }

  private async checkSeries(seriesId: number): Promise<number> {
    const files = await this.listRecentFiles(seriesId)
    for (const file of files) await this.checkFile(file)
    return files.length
  }

  private async listRecentFiles(seriesId: number): Promise<ImportedFile[]> {
    try {
      return await this.deps.files.listFilesSince(seriesId, new Date(this.now().getTime() - DAY_MS))
    } catch (error: unknown) {
      this.deps.logger.error('nothing to translate series failed', { seriesId, reason: messageOf(error) })
      return []
    }
  }

  private async checkFile(file: ImportedFile): Promise<void> {
    const handled = await this.deps.handled.read()
    const previous = handled.find(({ fileId }) => fileId === file.id)
    if (previous && (previous.isFinal || previous.attempts >= MAX_ATTEMPTS)) return
    const verdict = await judgeImport(this.deps, file, handled)
    if (verdict.kind === 'fine') return previous && this.forget(file.id)
    const entry = this.toEntry(file, verdict, (previous?.attempts ?? 0) + 1)
    // Recorded before touching anything: when it cannot be saved this throws, and nothing is replaced.
    await this.record(entry)
    this.log(verdict.kind === 'keep' ? entry : await this.settle(entry, await replaceFile(this.deps, entry)))
  }

  private toEntry(file: ImportedFile, verdict: Exclude<ImportVerdict, { kind: 'fine' }>, attempts: number): HandledImport {
    const outcome = verdict.kind === 'keep'
      ? { action: 'kept' as const, reason: verdict.reason, isFinal: verdict.isFinal, grabId: null }
      : { action: 'half_done' as const, reason: 'Troca interrompida', isFinal: false, grabId: verdict.grabId }
    return {
      fileId: file.id, seriesId: file.seriesId, episodeIds: file.episodes.map(({ id }) => id), title: titleOf(file),
      release: verdict.release, checkedAt: this.now().toISOString(), attempts, ...outcome,
    }
  }

  /** A replacement cut short, by an error or a deploy. With the file still there nothing happened, so it is judged again. */
  private async resumeHalfDone(): Promise<void> {
    const { files, handled } = this.deps
    const oldest = this.now().getTime() - DAY_MS
    const halfDone = (await handled.read()).filter(({ action, checkedAt }) => action === 'half_done' && Date.parse(checkedAt) >= oldest)
    for (const entry of halfDone) {
      if (await files.hasFile(entry.fileId)) await this.settle(entry, { action: 'kept' })
      else this.log(await this.settle(entry, await finishReplacement(this.deps, entry)))
    }
  }

  private async settle(entry: HandledImport, outcome: Partial<HandledImport>): Promise<HandledImport> {
    const settled = { ...entry, ...outcome }
    await this.record(settled)
    return settled
  }

  private async record(entry: HandledImport): Promise<void> {
    const others = (await this.deps.handled.read()).filter(({ fileId }) => fileId !== entry.fileId)
    await this.deps.handled.save([entry, ...others])
  }

  private async forget(goneId: number): Promise<void> {
    await this.deps.handled.save((await this.deps.handled.read()).filter(({ fileId }) => fileId !== goneId))
  }

  private async dropOldRecords(): Promise<void> {
    const entries = await this.deps.handled.read()
    const recent = entries.filter(({ checkedAt }) => Date.parse(checkedAt) >= this.now().getTime() - RECORD_MAX_AGE_MS)
    if (recent.length < entries.length) await this.deps.handled.save(recent)
  }

  private log({ seriesId, title, release, action, reason, attempts }: HandledImport): void {
    const write = action === 'half_done' ? this.deps.logger.error : this.deps.logger.info
    write('nothing to translate handled', { seriesId, title, release, action, reason, attempts })
  }
}

const twoDigits = (value: number) => String(value).padStart(2, '0')

/** `Series - S01E03`, or `Series - S01E03E04` for a double episode. */
function titleOf({ seriesTitle, episodes }: ImportedFile): string {
  const numbers = episodes.map(({ episodeNumber }) => `E${twoDigits(episodeNumber)}`).join('')
  return `${seriesTitle} - S${twoDigits(episodes[0].seasonNumber)}${numbers}`
}
