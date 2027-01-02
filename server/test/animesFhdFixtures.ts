import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ANIMESFHD, type DubbedSource } from '../animesfhd/dubbedSources.js'
import { SiteClient } from '../animesfhd/siteClient.js'
import { SiteLimits, type SiteLimitsOptions } from '../animesfhd/siteLimits.js'
import { createJsonLogger } from '../logger.js'
import type { SeriesLink, SeriesLinks } from '../animesfhd/seriesLinks.js'
import type { SeriesNumbering } from '../sonarr/seriesNumbering.js'
import { DUKE_ENTRY, LOCAL_POLICY } from './FakeAnimesFhd.js'
import { CLIP_SECONDS } from './tinyVideo.js'

export const DUKE_IMDB = 'tt13971512'
/** What FakeSonarrGateway needs for series 7 to be in the dubbed mode. */
export const DUBBED_PROFILE = { seriesProfiles: { 7: { title: 'Duke', profileId: 36 } }, qualityProfiles: [{ id: 36, name: 'HD · Dublado' }, { id: 35, name: 'HD · Legenda pt-BR' }] }

export const DUKE_LINK: SeriesLink = { seriesId: 7, entryId: DUKE_ENTRY, name: 'Shinigami Bocchan to Kuro Maid (Dublado)' }

/** A client for the fake site, with its own limits and nothing counted yet. @example const { site } = await testSite() */
export async function testSite(options: Partial<SiteLimitsOptions> = {}, source: DubbedSource = ANIMESFHD): Promise<{ site: SiteClient; limits: SiteLimits }> {
  const limits = await SiteLimits.open(source, mkdtempSync(join(tmpdir(), 'afhd-limits-')), { logger: createJsonLogger(() => {}), random: () => 0, ...options })
  return { site: new SiteClient(LOCAL_POLICY, limits), limits }
}

/** Duke of Death in Sonarr: three seasons of 12, ids 101 to 136 in absolute order, as long as the clip of makeMp4. Without an IMDb id, only AnimesFHD serves it. */
export function dukeNumbering(idsWithFile: number[] = [], unmonitored: number[] = [], imdbId: string | null = null): SeriesNumbering {
  return {
    title: 'The Duke of Death and His Maid', isAnime: true, imdbId,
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
