import { mangasHttp } from '../../../lib/http';
import type {
	MangasStatusResponse,
	Plugin,
	MangaListItem,
	MangaFromPlugin,
	AddMangaPayload,
	LinkConnectorPayload,
	UpdateCookiePayload,
	UpdateCredentialsPayload,
	Chapter,
	ChapterSource,
	BlockedChapter,
	ReplaceChapterPayload,
	MissingChapter,
	CoverSuggestionsResponse,
	KavitaCleanupResult,
	ConnectorSwitch,
	ConnectorSwitchPayload
} from './types';

export async function fetchMangasStatus(): Promise<MangasStatusResponse> {
	const { data } = await mangasHttp.get<MangasStatusResponse>('/status');
	return data;
}

export async function fetchPlugins(): Promise<Plugin[]> {
	const { data } = await mangasHttp.get<Plugin[]>('/mangas/plugins');
	return data;
}

export async function updateCookie(
	payload: UpdateCookiePayload
): Promise<void> {
	await mangasHttp.post('/mangas/adm/cookie', payload);
}

export async function updateCredentials(
	payload: UpdateCredentialsPayload
): Promise<void> {
	await mangasHttp.post('/mangas/adm/credentials', payload);
}

/** Enqueues a chapter search for every registered manga on every connector. */
export async function searchAllChapters(): Promise<void> {
	await mangasHttp.get('/mangas/adm/update-mangas');
}

/**
 * Re-scrapes one connector's catalog now, so titles new on the site show up in
 * the add search before the 7-day cache expires.
 * @example await refreshPluginCatalog('nexustoons');
 */
export async function refreshPluginCatalog(idPlugin: string): Promise<void> {
	await mangasHttp.post(`/mangas/adm/catalog/${encodeURIComponent(idPlugin)}/refresh`);
}

/**
 * Enqueues the cover hash index sync of one connector, or of every connector
 * when idPlugin is omitted, so cover suggestions see new catalog covers.
 * @example await syncCoverIndex('nexustoons');
 */
export async function syncCoverIndex(idPlugin?: string): Promise<void> {
	// No body, not null: with the JSON Content-Type axios would send the
	// literal `null`, which express.json() strict mode rejects with a 400.
	await mangasHttp.post('/mangas/adm/covers/sync', undefined, { params: idPlugin ? { idPlugin } : {} });
}

/**
 * Deletes on disk the chapters fully read in Kavita (keeps each manga's last
 * one) and waits for the result.
 * @example const { totalDeleted } = await cleanupKavita();
 */
export async function cleanupKavita(): Promise<KavitaCleanupResult> {
	const { data } = await mangasHttp.post<KavitaCleanupResult>('/mangas/adm/kavita/cleanup');
	return data;
}

export async function fetchMangaList(): Promise<MangaListItem[]> {
	const { data } = await mangasHttp.get<MangaListItem[]>('/mangas/adm');
	return data;
}

export async function deleteManga(idManga: number): Promise<void> {
	await mangasHttp.delete(`/mangas/adm/${idManga}`);
}

const CATALOG_DOWNLOADING = 202;

/** Returns null while the plugin's catalog is still being downloaded (202). */
export async function fetchMangasByPlugin(
	idPlugin: string
): Promise<MangaFromPlugin[] | null> {
	const { status, data } = await mangasHttp.get<MangaFromPlugin[]>(
		`/mangas/${idPlugin}`
	);
	if (status === CATALOG_DOWNLOADING) return null;
	return data;
}

export async function addManga(
	payload: AddMangaPayload
): Promise<{ idManga: number }> {
	const { data } = await mangasHttp.post<{ idManga: number }>(
		'/mangas/adm',
		payload
	);
	return data;
}

export async function linkConnector(
	idManga: number,
	payload: LinkConnectorPayload
): Promise<void> {
	await mangasHttp.post(`/mangas/adm/${idManga}/connectors`, payload);
}

export async function setAllConnectorsActive(
	idManga: number,
	isActive: boolean
): Promise<void> {
	await mangasHttp.patch(`/mangas/adm/${idManga}/connectors`, { isActive });
}

export async function setConnectorActive(
	idManga: number,
	idPlugin: string,
	isActive: boolean
): Promise<void> {
	await mangasHttp.patch(`/mangas/adm/${idManga}/connectors/${idPlugin}`, {
		isActive
	});
}

export async function fetchChapters(idManga: number): Promise<Chapter[]> {
	const { data } = await mangasHttp.get<Chapter[]>(`/mangas/adm/${idManga}/chapters`);
	return data;
}

/** Asks every active connector for its chapter list, so it can take a while. */
export async function fetchMissingChapters(idManga: number): Promise<MissingChapter[]> {
	const { data } = await mangasHttp.get<MissingChapter[]>(`/mangas/adm/${idManga}/chapters/missing`);
	return data;
}

/** Enqueues a known chapter to be downloaded (again) from its connector. */
export async function redownloadChapter(idManga: number, idChapter: number): Promise<void> {
	await mangasHttp.post(`/mangas/adm/${idManga}/chapters/${idChapter}/redownload`);
}

/**
 * Candidate sources (one per linked connector) to replace a chapter with.
 * @example const sources = await fetchChapterSources(1, 5);
 */
export async function fetchChapterSources(idManga: number, idChapter: number): Promise<ChapterSource[]> {
	const { data } = await mangasHttp.get<ChapterSource[]>(`/mangas/adm/${idManga}/chapters/${idChapter}/sources`);
	return data;
}

/**
 * Swaps a chapter for the same one from another connector.
 * @example await replaceChapterSource(1, 5, { idMangaConnector: 3, idChapterPlugin: 'c-9' });
 */
export async function replaceChapterSource(
	idManga: number,
	idChapter: number,
	payload: ReplaceChapterPayload
): Promise<void> {
	await mangasHttp.post(`/mangas/adm/${idManga}/chapters/${idChapter}/replace`, payload);
}

/**
 * Deletes a chapter and blocks it from being downloaded again; reason may be ''.
 * @example await blockChapter(1, 5, 'raw coreano');
 */
export async function blockChapter(idManga: number, idChapter: number, reason: string): Promise<void> {
	await mangasHttp.post(`/mangas/adm/${idManga}/chapters/${idChapter}/block`, { reason });
}

/** Chapters blocked for one manga. @example await fetchBlockedChapters(1) */
export async function fetchBlockedChapters(idManga: number): Promise<BlockedChapter[]> {
	const { data } = await mangasHttp.get<BlockedChapter[]>(`/mangas/adm/${idManga}/blocked-chapters`);
	return data;
}

/** Lets a blocked chapter be downloaded again. @example await unblockChapter(1, 2) */
export async function unblockChapter(idManga: number, idBlockedChapter: number): Promise<void> {
	await mangasHttp.delete(`/mangas/adm/${idManga}/blocked-chapters/${idBlockedChapter}`);
}

export async function fetchCoverSuggestions(): Promise<CoverSuggestionsResponse> {
	const { data } = await mangasHttp.get<CoverSuggestionsResponse>('/mangas/adm/suggestions');
	return data;
}

export async function acceptCoverSuggestion(idSuggestion: number): Promise<void> {
	await mangasHttp.post(`/mangas/adm/suggestions/${idSuggestion}/accept`);
}

export async function dismissCoverSuggestion(idSuggestion: number): Promise<void> {
	await mangasHttp.post(`/mangas/adm/suggestions/${idSuggestion}/dismiss`);
}

/** Dismissed suggestions, in no useful order. @example await fetchDismissedCoverSuggestions() */
export async function fetchDismissedCoverSuggestions(): Promise<CoverSuggestionsResponse> {
	const { data } = await mangasHttp.get<CoverSuggestionsResponse>('/mangas/adm/suggestions', { params: { status: 'dismissed' } });
	return data;
}

/** Makes a dismissed suggestion pending again; 409 when it is not dismissed. @example await restoreCoverSuggestion(3) */
export async function restoreCoverSuggestion(idSuggestion: number): Promise<void> {
	await mangasHttp.post(`/mangas/adm/suggestions/${idSuggestion}/restore`);
}

/** Every connector with its global on/off state. @example await fetchConnectorSwitches() */
export async function fetchConnectorSwitches(): Promise<ConnectorSwitch[]> {
	const { data } = await mangasHttp.get<ConnectorSwitch[]>('/mangas/adm/connector-switches');
	return data;
}

/** Turns a connector off (optional reason) or on. @example await setConnectorSwitch('wicomix', { enabled: false, reason: 'paywall' }) */
export async function setConnectorSwitch(idPlugin: string, payload: ConnectorSwitchPayload): Promise<void> {
	await mangasHttp.put(`/mangas/adm/connector-switches/${encodeURIComponent(idPlugin)}`, payload);
}
