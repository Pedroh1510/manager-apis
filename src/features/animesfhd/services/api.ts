import { serverHttp } from '../../../lib/http';
import type { DownloadRequest, EntrySummary, LinkPreview, SeriesLink, SiteDownloads } from './types';

/** Dubbed entries first. */
export async function searchEntries(text: string): Promise<EntrySummary[]> {
	const { data } = await serverHttp.get<EntrySummary[]>('/animesfhd/search', { params: { q: text } });
	return data;
}

/** Saves nothing. */
export async function fetchLinkPreview(seriesId: number, entryId: string): Promise<LinkPreview> {
	const { data } = await serverHttp.get<LinkPreview>(`/animesfhd/series/${seriesId}/preview`, { params: { entryId } });
	return data;
}

export async function fetchSeriesLink(seriesId: number): Promise<SeriesLink | null> {
	const { data } = await serverHttp.get<{ link: SeriesLink | null }>(`/animesfhd/series/${seriesId}/link`);
	return data.link;
}

export async function saveSeriesLink(seriesId: number, entryId: string): Promise<SeriesLink> {
	const { data } = await serverHttp.put<{ link: SeriesLink }>(`/animesfhd/series/${seriesId}/link`, { entryId });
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

/** 202: a refusal by the site shows up later, in the downloads. */
export async function requestDownload(seriesId: number, request: DownloadRequest): Promise<{ queued: number }> {
	const { data } = await serverHttp.post<{ queued: number }>(`/animesfhd/series/${seriesId}/downloads`, request);
	return data;
}

/** An episode that Sonarr is already importing still ends. */
export async function stopDownloads(seriesId: number): Promise<void> {
	await serverHttp.delete(`/animesfhd/series/${seriesId}/downloads`);
}
