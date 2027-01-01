import { useSearchParams } from 'react-router-dom';
import { toMissingSort } from '../lib/missingSorts';
import type { MissingSort } from '../services/types';

/**
 * Missing screen state lives in the URL (`?nome=&semLancamento=1&ordem=&page=`); what is at its default stays out of it.
 * @example const { page, name, onlyWithoutRelease, sort, setPage, setName } = useMissingParams()
 */
export function useMissingParams() {
	const [search, setSearch] = useSearchParams();
	const page = Number(search.get('page'));

	function setParam(key: 'nome' | 'semLancamento' | 'ordem' | 'page', value: string) {
		setSearch((current) => {
			const next = new URLSearchParams(current);
			// Another filter or order is another list, so it starts from page 1.
			next.delete('page');
			if (value) next.set(key, value);
			else next.delete(key);
			return next;
		}, { replace: true });
	}

	return {
		page: Number.isInteger(page) && page > 0 ? page : 1,
		name: search.get('nome') ?? '',
		onlyWithoutRelease: search.get('semLancamento') === '1',
		sort: toMissingSort(search.get('ordem')),
		setPage: (next: number) => setParam('page', next > 1 ? String(next) : ''),
		setName: (name: string) => setParam('nome', name),
		setOnlyWithoutRelease: (isOn: boolean) => setParam('semLancamento', isOn ? '1' : ''),
		setSort: (sort: MissingSort) => setParam('ordem', sort)
	};
}
