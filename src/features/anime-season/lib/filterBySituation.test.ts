import { describe, expect, it } from 'vitest';
import type { SituationsById } from '../services/types';
import { seasonItem } from '../test/fixtures';
import { filterBySituation } from './filterBySituation';

const ITEMS = [1, 2, 3, 4, 5].map((id) => seasonItem({ id }));
const SITUATIONS: SituationsById = {
	1: { kind: 'inSonarr', seriesId: 7, seasonNumber: 1 },
	2: { kind: 'probable', seriesId: 8 },
	3: { kind: 'seasonUnmonitored', seriesId: 9, seasonNumber: 2 },
	4: { kind: 'seasonUnlisted', seriesId: 9, seasonNumber: 3 }
};
const idsFor = (filter: 'all' | 'outside' | 'inSonarr') => filterBySituation(ITEMS, SITUATIONS, filter).map(({ id }) => id);

describe('filterBySituation', () => {
	it('"No Sonarr" keeps only the certain match and "Fora" everything else', () => {
		expect(idsFor('all')).toEqual([1, 2, 3, 4, 5]);
		expect(idsFor('inSonarr')).toEqual([1]);
		expect(idsFor('outside')).toEqual([2, 3, 4, 5]);
	});
});
