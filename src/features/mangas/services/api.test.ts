import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mangasHttp } from '../../../lib/http';
import {
	fetchMangasStatus,
	fetchPlugins,
	updateCookie,
	updateCredentials,
	searchAllChapters,
	refreshPluginCatalog,
	syncCoverIndex,
	cleanupKavita,
	fetchMangaList,
	deleteManga,
	fetchMangasByPlugin,
	addManga,
	linkConnector,
	setAllConnectorsActive,
	setConnectorActive,
	fetchChapters,
	fetchMissingChapters,
	redownloadChapter,
	fetchChapterSources,
	replaceChapterSource,
	blockChapter,
	fetchBlockedChapters,
	unblockChapter,
	fetchCoverSuggestions,
	acceptCoverSuggestion,
	dismissCoverSuggestion,
	fetchDismissedCoverSuggestions,
	restoreCoverSuggestion,
	fetchConnectorSwitches,
	setConnectorSwitch
} from './api';

vi.mock('../../../lib/http', () => ({
	mangasHttp: {
		get: vi.fn(),
		post: vi.fn(),
		patch: vi.fn(),
		put: vi.fn(),
		delete: vi.fn()
	}
}));

const mockGet = vi.mocked(mangasHttp.get);
const mockPost = vi.mocked(mangasHttp.post);
const mockDelete = vi.mocked(mangasHttp.delete);
const mockPatch = vi.mocked(mangasHttp.patch);
const mockPut = vi.mocked(mangasHttp.put);

beforeEach(() => vi.clearAllMocks());

describe('fetchMangasStatus', () => {
	it('calls GET /status', async () => {
		mockGet.mockResolvedValue({ data: { status: 'ok' } });
		const result = await fetchMangasStatus();
		expect(mockGet).toHaveBeenCalledWith('/status');
		expect(result).toEqual({ status: 'ok' });
	});
});

describe('fetchPlugins', () => {
	it('calls GET /mangas/plugins', async () => {
		mockGet.mockResolvedValue({ data: [{ id: 'tcb', name: 'TCB Scans' }] });
		const result = await fetchPlugins();
		expect(mockGet).toHaveBeenCalledWith('/mangas/plugins');
		expect(result).toHaveLength(1);
	});
});

describe('updateCookie', () => {
	it('calls POST /mangas/adm/cookie with plugin and cookie', async () => {
		mockPost.mockResolvedValue({ data: {} });
		await updateCookie({ idPlugin: 'tcb', cookie: 'session=abc' });
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/cookie', {
			idPlugin: 'tcb',
			cookie: 'session=abc'
		});
	});
});

describe('updateCredentials', () => {
	it('calls POST /mangas/adm/credentials with payload', async () => {
		mockPost.mockResolvedValue({ data: {} });
		await updateCredentials({
			idPlugin: 'tcb',
			login: 'user',
			password: 'secret'
		});
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/credentials', {
			idPlugin: 'tcb',
			login: 'user',
			password: 'secret'
		});
	});
});

describe('searchAllChapters', () => {
	it('calls GET /mangas/adm/update-mangas without idPlugin so every connector is searched', async () => {
		mockGet.mockResolvedValue({ data: {} });
		await searchAllChapters();
		expect(mockGet).toHaveBeenCalledWith('/mangas/adm/update-mangas');
	});
});

describe('refreshPluginCatalog', () => {
	it('calls POST /mangas/adm/catalog/:idPlugin/refresh', async () => {
		mockPost.mockResolvedValue({ data: { idPlugin: 'nexustoons' } });
		await refreshPluginCatalog('nexustoons');
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/catalog/nexustoons/refresh');
	});

	it('encodes the plugin id in the path', async () => {
		mockPost.mockResolvedValue({ data: {} });
		await refreshPluginCatalog('a/b');
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/catalog/a%2Fb/refresh');
	});
});

describe('syncCoverIndex', () => {
	it('posts without a body so express.json() does not reject a literal null', async () => {
		mockPost.mockResolvedValue({ data: { idPlugin: null } });
		await syncCoverIndex();
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/covers/sync', undefined, { params: {} });
	});

	it('sends the selected plugin as idPlugin query param', async () => {
		mockPost.mockResolvedValue({ data: { idPlugin: 'nexustoons' } });
		await syncCoverIndex('nexustoons');
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/covers/sync', undefined, { params: { idPlugin: 'nexustoons' } });
	});
});

describe('cleanupKavita', () => {
	it('posts without a body and returns the cleanup result', async () => {
		mockPost.mockResolvedValue({ data: { totalDeleted: 3, mangasProcessed: 1 } });
		await expect(cleanupKavita()).resolves.toEqual({ totalDeleted: 3, mangasProcessed: 1 });
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/kavita/cleanup');
	});
});

describe('fetchMangaList', () => {
	it('calls GET /mangas/adm', async () => {
		mockGet.mockResolvedValue({ data: [] });
		const result = await fetchMangaList();
		expect(mockGet).toHaveBeenCalledWith('/mangas/adm');
		expect(result).toEqual([]);
	});
});

describe('deleteManga', () => {
	it('calls DELETE /mangas/adm/:idManga', async () => {
		mockDelete.mockResolvedValue({ data: {} });
		await deleteManga(42);
		expect(mockDelete).toHaveBeenCalledWith('/mangas/adm/42');
	});
});

describe('fetchMangasByPlugin', () => {
	it('calls GET /mangas/:idPlugin', async () => {
		mockGet.mockResolvedValue({ data: [] });
		await fetchMangasByPlugin('tcb');
		expect(mockGet).toHaveBeenCalledWith('/mangas/tcb');
	});

	it('returns null when the catalog is still downloading', async () => {
		mockGet.mockResolvedValue({ status: 202, data: '' });
		expect(await fetchMangasByPlugin('tcb')).toBeNull();
	});

	it('returns the list when the catalog is ready', async () => {
		mockGet.mockResolvedValue({
			status: 200,
			data: [{ id: '1', title: 'Black Clover' }]
		});
		expect(await fetchMangasByPlugin('tcb')).toEqual([
			{ id: '1', title: 'Black Clover' }
		]);
	});
});

describe('addManga', () => {
	it('calls POST /mangas/adm with title only and returns idManga', async () => {
		mockPost.mockResolvedValue({ data: { idManga: 7 } });
		const result = await addManga({ title: 'Naruto' });
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm', { title: 'Naruto' });
		expect(result).toEqual({ idManga: 7 });
	});
});

describe('linkConnector', () => {
	it('calls POST /mangas/adm/:idManga/connectors with payload', async () => {
		mockPost.mockResolvedValue({ data: {} });
		await linkConnector(7, {
			idPlugin: 'tcb',
			idMangaPlugin: 'abc',
			titlePlugin: 'Naruto'
		});
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/7/connectors', {
			idPlugin: 'tcb',
			idMangaPlugin: 'abc',
			titlePlugin: 'Naruto'
		});
	});
});

describe('connector activation endpoints', () => {
	it('PATCHes every link or a single one', async () => {
		mockPatch.mockResolvedValue({ data: {} });

		await setAllConnectorsActive(7, true);
		await setConnectorActive(7, 'mangeek', false);

		expect(mockPatch).toHaveBeenNthCalledWith(1, '/mangas/adm/7/connectors', { isActive: true });
		expect(mockPatch).toHaveBeenNthCalledWith(2, '/mangas/adm/7/connectors/mangeek', { isActive: false });
	});
});

describe('fetchMangaList keeps the connectors array', () => {
	it('returns connectors as the API sent them', async () => {
		const connectors = [{ idMangaConnector: 3, idPlugin: 'tcb', titlePlugin: 'Naruto', isActive: true }];
		mockGet.mockResolvedValue({ data: [{ idManga: 1, title: 'Naruto', createdAt: '', updatedAt: '', connectors }] });

		const [first] = await fetchMangaList();

		expect(first.connectors).toEqual(connectors);
	});
});

describe('chapter endpoints', () => {
	it('call the chapter routes of a manga', async () => {
		mockGet.mockResolvedValue({ data: [] });
		await fetchChapters(1);
		await fetchMissingChapters(1);

		expect(mockGet.mock.calls.map(([url]) => url)).toEqual([
			'/mangas/adm/1/chapters',
			'/mangas/adm/1/chapters/missing'
		]);
	});

	it('redownloadChapter calls POST /mangas/adm/:idManga/chapters/:idChapter/redownload', async () => {
		mockPost.mockResolvedValue({ data: {} });

		await redownloadChapter(1, 5);

		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/1/chapters/5/redownload');
		expect(mockGet).not.toHaveBeenCalled();
	});
});

describe('cover suggestions', () => {
	it('fetchCoverSuggestions calls GET /mangas/adm/suggestions', async () => {
		const body = { suggestions: [], conflicts: [] };
		mockGet.mockResolvedValue({ data: body });

		await expect(fetchCoverSuggestions()).resolves.toEqual(body);
		expect(mockGet).toHaveBeenCalledWith('/mangas/adm/suggestions');
	});

	it('acceptCoverSuggestion calls POST /mangas/adm/suggestions/:id/accept', async () => {
		mockPost.mockResolvedValue({ data: {} });

		await acceptCoverSuggestion(3);
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/suggestions/3/accept');
	});

	it('dismissCoverSuggestion calls POST /mangas/adm/suggestions/:id/dismiss', async () => {
		mockPost.mockResolvedValue({ data: {} });

		await dismissCoverSuggestion(4);
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/suggestions/4/dismiss');
	});

	it('fetchDismissedCoverSuggestions asks only for the dismissed ones', async () => {
		const body = { suggestions: [], conflicts: [] };
		mockGet.mockResolvedValue({ data: body });

		await expect(fetchDismissedCoverSuggestions()).resolves.toEqual(body);
		expect(mockGet).toHaveBeenCalledWith('/mangas/adm/suggestions', { params: { status: 'dismissed' } });
	});

	it('restoreCoverSuggestion calls POST /mangas/adm/suggestions/:id/restore without a body', async () => {
		mockPost.mockResolvedValue({ data: { idSuggestion: 3, status: 'pending' } });

		await restoreCoverSuggestion(3);
		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/suggestions/3/restore');
	});
});

describe('fetchConnectorSwitches', () => {
	it('calls GET /mangas/adm/connector-switches', async () => {
		const switches = [{ id: 'wicomix', url: 'u', enabled: false, disabledAt: null, disabledReason: null, activeLinks: 3 }];
		mockGet.mockResolvedValue({ data: switches });
		const result = await fetchConnectorSwitches();
		expect(mockGet).toHaveBeenCalledWith('/mangas/adm/connector-switches');
		expect(result).toEqual(switches);
	});
});

describe('setConnectorSwitch', () => {
	it('PUTs enabled and reason for the connector', async () => {
		mockPut.mockResolvedValue({});
		await setConnectorSwitch('wicomix', { enabled: false, reason: 'paywall' });
		expect(mockPut).toHaveBeenCalledWith('/mangas/adm/connector-switches/wicomix', {
			enabled: false,
			reason: 'paywall'
		});
	});
});

describe('chapter fix endpoints', () => {
	it('fetchChapterSources calls GET .../chapters/:id/sources', async () => {
		mockGet.mockResolvedValue({ data: [{ idMangaConnector: 3 }] });

		const result = await fetchChapterSources(1, 5);

		expect(mockGet).toHaveBeenCalledWith('/mangas/adm/1/chapters/5/sources');
		expect(result).toEqual([{ idMangaConnector: 3 }]);
	});

	it('replaceChapterSource posts the new source', async () => {
		mockPost.mockResolvedValue({ data: { idChapter: 9 } });

		await replaceChapterSource(1, 5, { idMangaConnector: 3, idChapterPlugin: 'c-1' });

		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/1/chapters/5/replace', {
			idMangaConnector: 3,
			idChapterPlugin: 'c-1'
		});
	});

	it('blockChapter posts the reason, empty allowed', async () => {
		mockPost.mockResolvedValue({ data: { idBlockedChapter: 2 } });

		await blockChapter(1, 5, '');

		expect(mockPost).toHaveBeenCalledWith('/mangas/adm/1/chapters/5/block', { reason: '' });
	});

	it('fetchBlockedChapters calls GET .../blocked-chapters', async () => {
		mockGet.mockResolvedValue({ data: [] });

		await fetchBlockedChapters(1);

		expect(mockGet).toHaveBeenCalledWith('/mangas/adm/1/blocked-chapters');
	});

	it('unblockChapter calls DELETE .../blocked-chapters/:id', async () => {
		mockDelete.mockResolvedValue({ data: undefined });

		await unblockChapter(1, 2);

		expect(mockDelete).toHaveBeenCalledWith('/mangas/adm/1/blocked-chapters/2');
	});
});
