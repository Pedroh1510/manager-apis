import type { SeriesLookupResult } from '../services/types';

export type LookupStatus = 'all' | 'upcoming' | 'continuing' | 'ended';

export interface LookupFilters {
	/** As typed: anything but four digits does not filter yet. */
	yearFrom: string;
	yearTo: string;
	status: LookupStatus;
	onlyAnimation: boolean;
}

const FULL_YEAR = /^\d{4}$/;
/** Sonarr's year for a series without a premiere date. */
const UNKNOWN_YEAR = 0;

function isInYears(year: number, yearFrom: string, yearTo: string): boolean {
	const from = FULL_YEAR.test(yearFrom) ? Number(yearFrom) : null;
	const to = FULL_YEAR.test(yearTo) ? Number(yearTo) : null;
	if (from === null && to === null) return true;
	return year !== UNKNOWN_YEAR && year >= (from ?? -Infinity) && year <= (to ?? Infinity);
}

/**
 * Whether a lookup result passes every filter; both year ends are inclusive.
 * @example results.filter((series) => matchesLookupFilters(series, filters))
 */
export function matchesLookupFilters(series: SeriesLookupResult, { yearFrom, yearTo, status, onlyAnimation }: LookupFilters): boolean {
	return isInYears(series.year, yearFrom, yearTo) && (status === 'all' || series.status === status) && (!onlyAnimation || series.isAnimation);
}
