import type { SeriesFolder } from '../extractedSubtitles/subtitleFiles.js'

/** @example new FakeSeriesFolder(['/tv/Primal/S01E01.mkv', '/tv/Primal/S01E01.en.srt']) */
export class FakeSeriesFolder implements SeriesFolder {
  readonly reads: string[] = []
  failWith: string | null = null

  constructor(private readonly paths: string[] = []) {}

  async listSeriesFiles(seriesPath: string): Promise<string[]> {
    this.reads.push(seriesPath)
    if (this.failWith) throw new Error(this.failWith)
    return this.paths.filter((path) => path.startsWith(`${seriesPath}/`))
  }
}
