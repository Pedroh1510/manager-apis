export type PendencyType = 'nothing_to_translate' | 'failed_translation' | 'stalled_torrent' | 'transcode_error' | 'blocked_chapter';

export interface Pendency {
	/** Changes with the item, so an ignored one comes back by itself. */
	key: string;
	title: string;
	detail: string | null;
	/** ISO date; null when the service never recorded one. */
	date: string | null;
	/** Path in this app where it is solved. */
	href: string;
	/** The episode that needs another release; only in "Sem legenda para traduzir". */
	releaseSearch?: { seriesId: number; episodeId: number };
}

export interface PendencyGroup {
	type: PendencyType;
	/** `unavailable`: the service is down or off, and does not count. */
	state: 'ok' | 'unavailable';
	/** Why it is unavailable, in pt-BR. */
	reason: string | null;
	items: Pendency[];
	ignored: Pendency[];
}

/** `GET /api/pendencies` */
export interface PendencyReport {
	groups: PendencyGroup[];
	/** Every item that is not ignored. */
	count: number;
}
