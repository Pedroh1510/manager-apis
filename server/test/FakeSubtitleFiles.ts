import { basename, dirname } from 'node:path'
import type { SubtitleFiles, VideoOnDisk } from '../extractedSubtitles/subtitleFiles.js'

/**
 * The series folder in memory: a removed path is gone from the next listing.
 * @example new FakeSubtitleFiles(['/tv/Primal/S01E01.mkv', '/tv/Primal/S01E01.th.srt'])
 */
export class FakeSubtitleFiles implements SubtitleFiles {
  readonly removed: string[] = []
  /** path (a video for listBeside, a subtitle for remove) -> error message */
  readonly failures = new Map<string, string>()
  notReady: string | null = null

  constructor(private paths: string[]) {}

  async assertReady(): Promise<void> {
    if (this.notReady) throw new Error(this.notReady)
  }

  async listBeside({ path }: VideoOnDisk): Promise<string[]> {
    this.failIfAsked(path)
    return this.paths.filter((item) => dirname(item) === dirname(path)).map((item) => basename(item))
  }

  async remove(path: string): Promise<void> {
    this.failIfAsked(path)
    this.paths = this.paths.filter((item) => item !== path)
    this.removed.push(path)
  }

  private failIfAsked(path: string): void {
    const message = this.failures.get(path)
    if (message) throw new Error(message)
  }
}
