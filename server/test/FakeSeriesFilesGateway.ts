import type { SeriesFiles, SeriesFilesGateway } from '../extractedSubtitles/seriesFilesGateway.js'
import { SonarrGatewayError } from '../sonarr/sonarrGateway.js'

/** @example new FakeSeriesFilesGateway([{ id: 217, title: 'Primal', path: '/tv/Primal', files: [] }]) */
export class FakeSeriesFilesGateway implements SeriesFilesGateway {
  readonly reads: number[] = []
  /** Reading this series fails. */
  failSeries: number | null = null

  constructor(private readonly series: SeriesFiles[]) {}

  async readSeriesFiles(seriesId: number): Promise<SeriesFiles> {
    this.reads.push(seriesId)
    const found = this.series.find(({ id }) => id === seriesId)
    if (!found || seriesId === this.failSeries) throw new SonarrGatewayError(`série ${seriesId} falhou`)
    return found
  }
}
