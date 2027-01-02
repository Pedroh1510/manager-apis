import type { SeriesLink, SeriesLinks } from '../animesfhd/seriesLinks.js'
import type { SeriesNumbering } from '../sonarr/seriesNumbering.js'
import { DUKE_ENTRY } from './FakeAnimesFhd.js'
import { CLIP_SECONDS } from './tinyVideo.js'

export const DUKE_LINK: SeriesLink = { seriesId: 7, entryId: DUKE_ENTRY, name: 'Shinigami Bocchan to Kuro Maid (Dublado)' }

/** Duke of Death in Sonarr: three seasons of 12, ids 101 to 136 in absolute order, as long as the clip of makeMp4. */
export function dukeNumbering(idsWithFile: number[] = [], unmonitored: number[] = []): SeriesNumbering {
  return {
    title: 'The Duke of Death and His Maid', isAnime: true,
    episodes: Array.from({ length: 36 }, (_, index) => ({
      id: 101 + index, seasonNumber: Math.floor(index / 12) + 1, episodeNumber: (index % 12) + 1, absoluteNumber: index + 1, title: `Title ${index + 1}`,
      state: idsWithFile.includes(101 + index) ? 'downloaded' as const : 'missing' as const, monitored: !unmonitored.includes(101 + index), runtimeSeconds: CLIP_SECONDS,
    })),
  }
}

export class InMemorySeriesLinks implements SeriesLinks {
  constructor(private links: SeriesLink[] = []) {}

  async find(seriesId: number): Promise<SeriesLink | null> {
    return this.links.find((link) => link.seriesId === seriesId) ?? null
  }

  async save(link: SeriesLink): Promise<void> {
    this.links = [...this.links.filter(({ seriesId }) => seriesId !== link.seriesId), link]
  }

  async remove(seriesId: number): Promise<void> {
    this.links = this.links.filter((link) => link.seriesId !== seriesId)
  }
}
