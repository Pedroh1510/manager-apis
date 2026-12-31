import { useSearchParams } from 'react-router-dom';
import type { LookupFilters, LookupStatus } from '../lib/filterLookup';

const STATUSES: LookupStatus[] = ['upcoming', 'continuing', 'ended'];

/**
 * Add-series state lives in the URL (`?q=&de=&ate=&status=&animacao=1`); defaults stay out of it.
 * @example const { term, filters, setTerm, setFilters } = useLookupParams()
 */
export function useLookupParams() {
	const [search, setSearch] = useSearchParams();
	const rawStatus = search.get('status');
	const filters: LookupFilters = {
		yearFrom: search.get('de') ?? '',
		yearTo: search.get('ate') ?? '',
		status: STATUSES.find((status) => status === rawStatus) ?? 'all',
		onlyAnimation: search.get('animacao') === '1'
	};

	/** Empty values are removed from the URL. */
	function patchSearch(patch: Record<string, string>) {
		setSearch((current) => {
			const next = new URLSearchParams(current);
			for (const [key, value] of Object.entries(patch)) {
				if (value) next.set(key, value);
				else next.delete(key);
			}
			return next;
		}, { replace: true });
	}

	function setFilters(change: Partial<LookupFilters>) {
		const { yearFrom, yearTo, status, onlyAnimation } = { ...filters, ...change };
		patchSearch({ de: yearFrom, ate: yearTo, status: status === 'all' ? '' : status, animacao: onlyAnimation ? '1' : '' });
	}

	return { term: search.get('q') ?? '', filters, setTerm: (term: string) => patchSearch({ q: term }), setFilters };
}
