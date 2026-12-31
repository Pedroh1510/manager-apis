import { normalizeText } from '../../../lib/normalizeText';
import type { AnimeSeasonItem } from '../services/types';

/**
 * Items whose title or English title contains `search`, ignoring case and accents; blank keeps all.
 * @example filterSeasonItems(items, 'FRIEREN') // matches "Frieren: Beyond Journey's End"
 */
export function filterSeasonItems(items: AnimeSeasonItem[], search: string): AnimeSeasonItem[] {
	const needle = normalizeText(search.trim());
	if (!needle) return items;
	return items.filter(({ title, titleEnglish }) => normalizeText(`${title}\n${titleEnglish ?? ''}`).includes(needle));
}
