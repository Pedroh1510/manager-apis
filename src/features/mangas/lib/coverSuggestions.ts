import type { CoverSuggestion, CoverSuggestionConflict } from '../services/types';

export const BAND_LABEL = { strong: 'Forte', possible: 'Possível' } as const;
export const BAND_VARIANT = { strong: 'success', possible: 'warning' } as const;

/**
 * Whether the catalog item is already linked to another registered manga.
 * @example isConflict({ ...suggestion, conflictIdManga: 12, conflictTitle: 'Bleach' }) // true
 */
export function isConflict(suggestion: CoverSuggestion): suggestion is CoverSuggestionConflict {
	return 'conflictIdManga' in suggestion;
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
