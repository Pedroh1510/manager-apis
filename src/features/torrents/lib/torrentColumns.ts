import type { SortDirection, TorrentSort } from './arrangeTorrents';

export interface TorrentColumn {
	sort: TorrentSort;
	label: string;
	/** Value of `?ordem=`; URL words are Portuguese, like the other screens. */
	word: string;
	/** Direction of the first click on the header; the next click reverses it. */
	firstDirection: SortDirection;
}

/** The table columns, in display order. */
export const TORRENT_COLUMNS: readonly TorrentColumn[] = [
	{ sort: 'name', label: 'Nome', word: 'nome', firstDirection: 'asc' },
	{ sort: 'progress', label: 'Progresso', word: 'progresso', firstDirection: 'desc' },
	{ sort: 'speed', label: 'Velocidade', word: 'velocidade', firstDirection: 'desc' },
	{ sort: 'eta', label: 'ETA', word: 'eta', firstDirection: 'asc' },
	{ sort: 'category', label: 'Categoria', word: 'categoria', firstDirection: 'asc' },
	{ sort: 'added', label: 'Adicionado', word: 'adicionado', firstDirection: 'desc' }
];
