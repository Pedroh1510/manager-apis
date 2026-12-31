import { describe, expect, it } from 'vitest';
import type { SeriesLookupResult } from '../services/types';
import { matchesLookupFilters, type LookupFilters } from './filterLookup';

const NO_FILTER: LookupFilters = { yearFrom: '', yearTo: '', status: 'all', onlyAnimation: false };
const series = (tvdbId: number, year: number, status: string, isAnimation = false): SeriesLookupResult => ({
	tvdbId, title: `S${tvdbId}`, year, status, isAnimation, network: null, overview: null, genres: [], remotePoster: null, seriesId: null
});
const RESULTS = [series(1, 1999, 'continuing', true), series(2, 2010, 'ended'), series(3, 2027, 'upcoming', true), series(4, 0, 'upcoming')];
const idsFor = (filters: Partial<LookupFilters>) => RESULTS.filter((item) => matchesLookupFilters(item, { ...NO_FILTER, ...filters })).map(({ tvdbId }) => tvdbId);

describe('matchesLookupFilters', () => {
	it('keeps everything without filters', () => {
		expect(idsFor({})).toEqual([1, 2, 3, 4]);
	});

	it('bounds the year on both ends, inclusive', () => {
		expect(idsFor({ yearFrom: '2010' })).toEqual([2, 3]);
		expect(idsFor({ yearTo: '2010' })).toEqual([1, 2]);
		expect(idsFor({ yearFrom: '1999', yearTo: '2010' })).toEqual([1, 2]);
	});

	it('leaves a series without a year (0 in Sonarr) out of any year range', () => {
		expect(idsFor({ yearTo: '2030' })).toEqual([1, 2, 3]);
	});

	it('ignores a year still being typed', () => {
		expect(idsFor({ yearTo: '20' })).toEqual([1, 2, 3, 4]);
	});

	it('filters by status and by animation, together', () => {
		expect(idsFor({ status: 'ended' })).toEqual([2]);
		expect(idsFor({ onlyAnimation: true })).toEqual([1, 3]);
		expect(idsFor({ status: 'upcoming', onlyAnimation: true })).toEqual([3]);
	});
});
