import { normalizeText } from '../../../lib/normalizeText';
import type { ActiveTorrent } from '../services/types';

export type TorrentSort = 'name' | 'progress' | 'speed' | 'eta' | 'category' | 'added';
export type SortDirection = 'asc' | 'desc';

export interface TorrentsView {
	sort: TorrentSort;
	direction: SortDirection;
	/** Name filter as typed; blank keeps every torrent. */
	name: string;
}

// null means "no value": those rows stay last whichever the direction.
const SORT_KEY: Record<TorrentSort, (torrent: ActiveTorrent) => string | number | null> = {
	name: (torrent) => torrent.name,
	progress: (torrent) => torrent.progress,
	speed: (torrent) => torrent.downloadSpeed,
	eta: (torrent) => torrent.etaSeconds,
	category: (torrent) => torrent.category || null,
	added: (torrent) => torrent.addedOn
};

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

function compareValues(a: string | number, b: string | number): number {
	return typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b));
}

/**
 * The torrents whose name contains `view.name` (case and accents ignored), sorted by one column; ties keep the received order.
 * @example arrangeTorrents(data.active, { sort: 'eta', direction: 'asc', name: 'frieren' })
 */
export function arrangeTorrents(torrents: ActiveTorrent[], { sort, direction, name }: TorrentsView): ActiveTorrent[] {
	const needle = normalizeText(name.trim());
	const keyOf = SORT_KEY[sort];
	const sign = direction === 'asc' ? 1 : -1;
	return torrents
		.filter((torrent) => normalizeText(torrent.name).includes(needle))
		.sort((a, b) => {
			const [keyA, keyB] = [keyOf(a), keyOf(b)];
			if (keyA === null || keyB === null) return Number(keyA === null) - Number(keyB === null);
			return sign * compareValues(keyA, keyB);
		});
}
