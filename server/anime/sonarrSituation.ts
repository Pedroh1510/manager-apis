import type { LibrarySeries } from '../sonarr/seriesDetail.js'
import type { AnimeSeasonItem } from './animeSeasonTypes.js'
import type { AnimeIdMap, TvdbSeason } from './animeIdList.js'

/** "Situação no Sonarr" of GLOSSARY.md; an anime outside Sonarr has none. */
export type SonarrSituation =
  | { kind: 'inSonarr' | 'seasonUnmonitored' | 'seasonUnlisted'; seriesId: number; seasonNumber: number }
  /** Matched by title only, so the season is unknown. */
  | { kind: 'probable'; seriesId: number }

/** By AniList id; a missing id is outside Sonarr. */
export type SituationsById = Record<number, SonarrSituation>

type AnimeTitles = Pick<AnimeSeasonItem, 'id' | 'title' | 'titleEnglish'>

const SEASON_SUFFIXES = /\b(?:\d+(?:st|nd|rd|th) season|(?:season|part|cour) \d+)\b/g

/**
 * Lowercase letters and digits of any script, without "Season N", "Nth Season", "Part N" and "Cour N".
 * @example titleKey('Shangri-La Frontier 3rd Season') // 'shangrilafrontier'
 */
function titleKey(title: string): string {
  const words = title.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')
  return words.replace(SEASON_SUFFIXES, '').replaceAll(' ', '')
}

function indexByTitle(library: LibrarySeries[]): Map<string, LibrarySeries> {
  const index = new Map<string, LibrarySeries>()
  for (const series of library) {
    for (const key of series.titles.map(titleKey)) {
      if (key && !index.has(key)) index.set(key, series)
    }
  }
  return index
}

function situationInSeries({ id: seriesId, seasons }: LibrarySeries, seasonNumber: number): SonarrSituation {
  const season = seasons.find((candidate) => candidate.seasonNumber === seasonNumber)
  if (!season) return { kind: 'seasonUnlisted', seriesId, seasonNumber }
  return { kind: season.monitored ? 'inSonarr' : 'seasonUnmonitored', seriesId, seasonNumber }
}

/**
 * What the Sonarr library has of each anime: by TheTVDB id when the id list knows the anime,
 * by title (probable) only when it does not.
 * @example findSituations(list.items, await animeIds.read(), await sonarr.listLibrary())[182255]?.kind // 'inSonarr'
 */
export function findSituations(items: AnimeTitles[], ids: AnimeIdMap, library: LibrarySeries[]): SituationsById {
  const byTvdbId = new Map(library.map((series) => [series.tvdbId, series]))
  const byTitle = indexByTitle(library)

  const findByIds = ({ tvdbId, seasonNumber }: TvdbSeason): SonarrSituation | null => {
    const series = byTvdbId.get(tvdbId)
    return series ? situationInSeries(series, seasonNumber) : null
  }
  const findByTitle = ({ title, titleEnglish }: AnimeTitles): SonarrSituation | null => {
    const series = byTitle.get(titleKey(title)) ?? byTitle.get(titleKey(titleEnglish ?? ''))
    return series ? { kind: 'probable', seriesId: series.id } : null
  }

  const found = items.map((item) => {
    const known = ids.get(item.id)
    return [item.id, known ? findByIds(known) : findByTitle(item)] as const
  })
  return Object.fromEntries(found.filter(([, situation]) => situation !== null)) as SituationsById
}
