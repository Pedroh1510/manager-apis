import type { ReleaseSummary } from '../services/types';

/** The mark anime-rss puts in the title it sends to Sonarr. */
const ENGLISH_MARK = /\[legenda en\]/i;
/** Sonarr's fixed texts for a release of other episodes or of the whole season. */
const NOT_THIS_EPISODE = /^(episode wasn't requested|wrong (season|episode)|full season pack)/i;

/**
 * The releases with Legenda EN of the searched episode alone, also the refused ones, in the order they came.
 * @example englishReleasesOf(releases)[0].title // '[ToonsHub] Ryddel S01E12 1080p [Legenda EN]'
 */
export function englishReleasesOf(releases: ReleaseSummary[]): ReleaseSummary[] {
	return releases.filter(({ title, rejections }) => ENGLISH_MARK.test(title) && !rejections.some((reason) => NOT_THIS_EPISODE.test(reason)));
}
