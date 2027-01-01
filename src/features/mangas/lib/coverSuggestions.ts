import type { CoverSuggestion, CoverSuggestionConflict, CoverSuggestionsResponse } from '../services/types';

export const BAND_LABEL = { strong: 'Forte', possible: 'Possível' } as const;
export const BAND_VARIANT = { strong: 'success', possible: 'warning' } as const;
const ORIGIN_LABEL = { cover: 'Capa', title: 'Título', both: 'Capa + título' } as const;

export type CoverReference = { kind: 'link'; idPlugin: string; idMangaPlugin: string } | { kind: 'manga' } | { kind: 'unregistered' };

/**
 * What made the suggestion appear, or null when the API does not say.
 * @example originLabel({ ...suggestion, origin: 'both' }) // 'Capa + título'
 */
export function originLabel({ origin }: CoverSuggestion): string | null {
	return origin ? ORIGIN_LABEL[origin] : null;
}

/**
 * Similarity that sustains the suggestion: the cover's, or the title's when
 * only the title matched.
 * @example matchScore({ ...suggestion, score: null, titleSimilarity: 0.95 }) // 0.95
 */
export function matchScore({ score, titleSimilarity }: CoverSuggestion): number {
	return score ?? titleSimilarity ?? 0;
}

/**
 * Registered cover to compare with the catalog item. Title-only suggestions
 * have no matched cover and use the manga's; `unregistered` means the
 * suggestion is older than the recording of references.
 * @example coverReferenceOf({ ...suggestion, origin: 'title' }) // { kind: 'manga' }
 */
export function coverReferenceOf(suggestion: CoverSuggestion): CoverReference {
	const { origin, coverReferenceType, coverReferenceIdPlugin, coverReferenceIdMangaPlugin } = suggestion;
	if (coverReferenceType === 'link' && coverReferenceIdPlugin && coverReferenceIdMangaPlugin) {
		return { kind: 'link', idPlugin: coverReferenceIdPlugin, idMangaPlugin: coverReferenceIdMangaPlugin };
	}
	return { kind: coverReferenceType === 'manga' || origin === 'title' ? 'manga' : 'unregistered' };
}

/**
 * Pair of titles compared, or null when it was not recorded.
 * @example titlePairOf({ ...suggestion, referenceTitle: 'Solo Leveling', matchedTitle: 'Level Up' }) // { reference: 'Solo Leveling', matched: 'Level Up' }
 */
export function titlePairOf({ referenceTitle, matchedTitle }: CoverSuggestion): { reference: string; matched: string } | null {
	return referenceTitle && matchedTitle ? { reference: referenceTitle, matched: matchedTitle } : null;
}

/**
 * Whether the catalog item is already linked to another registered manga.
 * @example isConflict({ ...suggestion, conflictIdManga: 12, conflictTitle: 'Bleach' }) // true
 */
export function isConflict(suggestion: CoverSuggestion): suggestion is CoverSuggestionConflict {
	return 'conflictIdManga' in suggestion;
}

/**
 * Dismissed suggestions and conflicts in one list, the latest dismissed first.
 * @example latestDismissedFirst({ suggestions: [lastMonth], conflicts: [today] }) // [today, lastMonth]
 */
export function latestDismissedFirst({ suggestions, conflicts }: CoverSuggestionsResponse): CoverSuggestion[] {
	const decidedTime = ({ decidedAt }: CoverSuggestion) => (decidedAt ? Date.parse(decidedAt) : 0);
	return [...suggestions, ...conflicts].sort((a, b) => decidedTime(b) - decidedTime(a));
}

/**
 * Integer percentage of a 0-1 similarity score.
 * @example scorePercent(0.913) // '91%'
 */
export function scorePercent(score: number): string {
	return `${Math.round(score * 100)}%`;
}

/**
 * Suggestions grouped by manga, keeping the API order (strong, then score).
 * @example groupByManga([{ idManga: 1, ... }, { idManga: 1, ... }]) // [[1, [s1, s2]]]
 */
export function groupByManga(suggestions: CoverSuggestion[]): [number, CoverSuggestion[]][] {
	const groups = new Map<number, CoverSuggestion[]>();
	for (const suggestion of suggestions) {
		groups.set(suggestion.idManga, [...(groups.get(suggestion.idManga) ?? []), suggestion]);
	}
	return [...groups.entries()];
}
