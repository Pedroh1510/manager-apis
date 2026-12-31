import { describe, expect, it } from 'vitest';
import type { ActiveTorrent } from '../services/types';
import { arrangeTorrents, type SortDirection, type TorrentSort } from './arrangeTorrents';

const torrent = (name: string, overrides: Partial<ActiveTorrent> = {}): ActiveTorrent => ({
	hash: name, name, progress: 0, downloadSpeed: 0, etaSeconds: null, category: '', addedOn: 0, ...overrides
});

const TORRENTS = [
	torrent('Ação 10', { progress: 0.5, downloadSpeed: 300, etaSeconds: 60, category: 'tv', addedOn: 20 }),
	torrent('Zorro', { progress: 0.1, downloadSpeed: 100, etaSeconds: 120, category: 'Anime', addedOn: 30 }),
	torrent('acao 2', { progress: 0.9, downloadSpeed: 200, etaSeconds: null, category: '', addedOn: 10 })
];

const names = (sort: TorrentSort, direction: SortDirection, name = '') =>
	arrangeTorrents(TORRENTS, { sort, direction, name }).map((item) => item.name);

describe('arrangeTorrents', () => {
	it.each<[TorrentSort, string[], string[]]>([
		['name', ['acao 2', 'Ação 10', 'Zorro'], ['Zorro', 'Ação 10', 'acao 2']],
		['progress', ['Zorro', 'Ação 10', 'acao 2'], ['acao 2', 'Ação 10', 'Zorro']],
		['speed', ['Zorro', 'acao 2', 'Ação 10'], ['Ação 10', 'acao 2', 'Zorro']],
		['added', ['acao 2', 'Ação 10', 'Zorro'], ['Zorro', 'Ação 10', 'acao 2']]
	])('sorts by %s in both directions', (sort, ascending, descending) => {
		expect(names(sort, 'asc')).toEqual(ascending);
		expect(names(sort, 'desc')).toEqual(descending);
	});

	it('keeps torrents without an estimate last in both directions', () => {
		expect(names('eta', 'asc')).toEqual(['Ação 10', 'Zorro', 'acao 2']);
		expect(names('eta', 'desc')).toEqual(['Zorro', 'Ação 10', 'acao 2']);
	});

	it('keeps torrents without a category last in both directions', () => {
		expect(names('category', 'asc')).toEqual(['Zorro', 'Ação 10', 'acao 2']);
		expect(names('category', 'desc')).toEqual(['Ação 10', 'Zorro', 'acao 2']);
	});

	it.each(['ACAO', 'ação', '  Acão '])('filters by name ignoring case, accents and outer spaces: "%s"', (name) => {
		expect(names('eta', 'asc', name)).toEqual(['Ação 10', 'acao 2']);
	});

	it('does not change the received list', () => {
		const received = [...TORRENTS];
		arrangeTorrents(received, { sort: 'name', direction: 'desc', name: '' });
		expect(received).toEqual(TORRENTS);
	});
});
