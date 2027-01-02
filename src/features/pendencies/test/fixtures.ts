import type { Pendency, PendencyReport } from '../services/types';

export const KEPT: Pendency = {
	key: '["nothing_to_translate","5",900]',
	title: 'Chuhai Lips: Canned Flavor of Married Women - S01E03',
	detail: 'Nenhum outro lançamento aprovado',
	date: '2026-12-31T12:00:00.000Z',
	href: '/sonarr/217',
	releaseSearch: { seriesId: 217, episodeId: 5 }
};

export const STALLED: Pendency[] = [
	{ key: '["stalled_torrent","a1",0.08]', title: '[SubsPlease] Kagurabachi - 03 (1080p).mkv', detail: '8% baixado', date: '2026-12-30T09:30:00.000Z', href: '/torrents' },
	{ key: '["stalled_torrent","b2",0]', title: '9f2c5d1e7a3b4c6d8e0f1a2b3c4d5e6f7a8b9c0d', detail: 'Sem metadados', date: '2026-12-29T22:10:00.000Z', href: '/torrents' }
];

export const IGNORED_CHAPTER: Pendency = {
	key: '["blocked_chapter","3:c-9",8]',
	title: 'Frieren - Capítulo 12.5',
	detail: 'tcb: Páginas trocadas',
	date: '2026-12-31T08:00:00.000Z',
	href: '/mangas/4'
};

/** Three to solve, one ignored, Tdarr down and no failed translation. */
export const PENDENCY_REPORT: PendencyReport = {
	groups: [
		{ type: 'nothing_to_translate', state: 'ok', reason: null, items: [KEPT], ignored: [] },
		{ type: 'failed_translation', state: 'ok', reason: null, items: [], ignored: [] },
		{ type: 'stalled_torrent', state: 'ok', reason: null, items: STALLED, ignored: [] },
		{ type: 'transcode_error', state: 'unavailable', reason: 'Tdarr indisponível em http://tdarr:8265: timeout', items: [], ignored: [] },
		{ type: 'blocked_chapter', state: 'ok', reason: null, items: [], ignored: [IGNORED_CHAPTER] }
	],
	count: 3
};
