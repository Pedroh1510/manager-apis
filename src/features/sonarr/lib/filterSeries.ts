import { normalizeText } from '../../../lib/normalizeText';

interface SearchableSeries {
	title: string;
	alternateTitles: string[];
}

/**
 * Substring match on the title or any alternate title (romaji names for anime).
 * @example series.filter((s) => matchesSeriesQuery(s, 'shingeki'))
 */
export function matchesSeriesQuery(series: SearchableSeries, query: string): boolean {
	const needle = normalizeText(query.trim());
	if (!needle) return true;
	return [series.title, ...series.alternateTitles].some((title) => normalizeText(title).includes(needle));
}
