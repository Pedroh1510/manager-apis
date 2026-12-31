import type { AnimeIdMap, AnimeIdSource } from '../anime/animeIdList.js'

/**
 * In-memory AniList → TheTVDB ids; empty stands for a list that was never downloaded.
 * @example new FakeAnimeIdSource([[182255, { tvdbId: 424536, seasonNumber: 2 }]])
 */
export class FakeAnimeIdSource implements AnimeIdSource {
  private readonly ids: AnimeIdMap

  constructor(entries: [number, { tvdbId: number; seasonNumber: number }][] = []) {
    this.ids = new Map(entries)
  }

  async read(): Promise<AnimeIdMap> {
    return this.ids
  }
}
