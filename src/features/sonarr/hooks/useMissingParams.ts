import { useSearchParams } from 'react-router-dom';

/**
 * Missing screen state lives in the URL (`?nome=&page=`); no filter and page 1 stay out of it.
 * @example const { page, name, setPage, setName } = useMissingParams()
 */
export function useMissingParams() {
	const [search, setSearch] = useSearchParams();
	const page = Number(search.get('page'));

	function setParam(key: 'nome' | 'page', value: string) {
		setSearch((current) => {
			const next = new URLSearchParams(current);
			// Another name is another list, so it starts from page 1.
			next.delete('page');
			if (value) next.set(key, value);
			else next.delete(key);
			return next;
		}, { replace: true });
	}

	return {
		page: Number.isInteger(page) && page > 0 ? page : 1,
		name: search.get('nome') ?? '',
		setPage: (next: number) => setParam('page', next > 1 ? String(next) : ''),
		setName: (name: string) => setParam('nome', name)
	};
}
