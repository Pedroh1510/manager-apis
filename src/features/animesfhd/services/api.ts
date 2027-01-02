import { serverHttp } from '../../../lib/http';
import type { DownloadRequest, DownloadsOverview, EntrySummary, LinkPreview, SeriesLink, SiteDownloads } from './types';

/** The server makes a request over the limit per minute wait for its turn, so these may take longer than the others. */
export const SITE_TIMEOUT_MS = 3 * 60 * 1000;

/** `refresh` leaves aside the copy the server keeps for some hours. */
export interface ReadOptions {
	refresh?: boolean;
}
const refreshParam = ({ refresh }: ReadOptions) => (refresh ? { refresh } : {});

/** Dubbed entries first. */
export async function searchEntries(text: string, options: ReadOptions = {}): Promise<EntrySummary[]> {
	const { data } = await serverHttp.get<EntrySummary[]>('/animesfhd/search', { params: { q: text, ...refreshParam(options) }, timeout: SITE_TIMEOUT_MS });
	return data;
}

/** Saves nothing. */
export async function fetchLinkPreview(seriesId: number, entryId: string, options: ReadOptions = {}): Promise<LinkPreview> {
	const { data } = await serverHttp.get<LinkPreview>(`/animesfhd/series/${seriesId}/preview`, { params: { entryId, ...refreshParam(options) }, timeout: SITE_TIMEOUT_MS });
	return data;
}

export async function fetchSeriesLink(seriesId: number): Promise<SeriesLink | null> {
	const { data } = await serverHttp.get<{ link: SeriesLink | null }>(`/animesfhd/series/${seriesId}/link`);
	return data.link;
}

export async function saveSeriesLink(seriesId: number, entryId: string): Promise<SeriesLink> {
	const { data } = await serverHttp.put<{ link: SeriesLink }>(`/animesfhd/series/${seriesId}/link`, { entryId }, { timeout: SITE_TIMEOUT_MS });
	return data.link;
}

/** Also stops the downloads of the series. */
export async function deleteSeriesLink(seriesId: number): Promise<void> {
	await serverHttp.delete(`/animesfhd/series/${seriesId}/link`);
}

export async function fetchSiteDownloads(seriesId: number): Promise<SiteDownloads> {
	const { data } = await serverHttp.get<SiteDownloads>(`/animesfhd/series/${seriesId}/downloads`);
	return data;
}

/** The queue of every series and the limits of each source. */
export async function fetchDownloadsOverview(): Promise<DownloadsOverview> {
	const { data } = await serverHttp.get<DownloadsOverview>('/animesfhd/downloads');
	return data;
}

/** 202: a refusal by the site shows up later, in the downloads. */
export async function requestDownload(seriesId: number, request: DownloadRequest): Promise<{ queued: number }> {
	const { data } = await serverHttp.post<{ queued: number }>(`/animesfhd/series/${seriesId}/downloads`, request, { timeout: SITE_TIMEOUT_MS });
	return data;
}

/** An episode that Sonarr is already importing still ends. */
export async function stopDownloads(seriesId: number): Promise<void> {
	await serverHttp.delete(`/animesfhd/series/${seriesId}/downloads`);
}
