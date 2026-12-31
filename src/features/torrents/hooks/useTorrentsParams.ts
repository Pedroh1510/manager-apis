import { useSearchParams } from 'react-router-dom';
import type { TorrentsView } from '../lib/arrangeTorrents';
import { TORRENT_COLUMNS, type TorrentColumn } from '../lib/torrentColumns';

const DEFAULT_SORT = 'eta';

/**
 * Torrents screen state lives in the URL (`?ordem=&dir=&nome=`); defaults (ETA, ascending, no filter) stay out of it.
 * @example const { view, sortBy, setName } = useTorrentsParams()
 */
export function useTorrentsParams() {
	const [search, setSearch] = useSearchParams();
	const view: TorrentsView = {
		sort: TORRENT_COLUMNS.find(({ word }) => word === search.get('ordem'))?.sort ?? DEFAULT_SORT,
		direction: search.get('dir') === 'desc' ? 'desc' : 'asc',
		name: search.get('nome') ?? ''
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

	/** Sorts by the column, or reverses it when it is already the sorted one. */
	function sortBy({ sort, word, firstDirection }: TorrentColumn) {
		const reversed = view.direction === 'asc' ? 'desc' : 'asc';
		const direction = sort === view.sort ? reversed : firstDirection;
		patchSearch({ ordem: sort === DEFAULT_SORT ? '' : word, dir: direction === 'asc' ? '' : direction });
	}

	return { view, sortBy, setName: (name: string) => patchSearch({ nome: name }) };
}
