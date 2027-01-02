import { serverHttp } from '../../../lib/http';
import type {
	CalendarItem,
	CalendarQuery,
	AddedSeries,
	AddOptions,
	AddSeriesInput,
	CommandStatus,
	EpisodeDownload,
	ImportCandidate,
	ImportChoice,
	EpisodeToTranslate,
	ImportFileSource,
	LanguageMode,
	MissingFilters,
	MissingPage,
	ReleaseQuery,
	ReleaseSummary,
	SeriesDetail,
	SeriesLanguageMode,
	SeriesLookupResult,
	SeriesSubtitles,
	SeriesSummary,
	SonarrStatus,
	StuckDownload,
	UploadedFile
} from './types';

export async function fetchSeriesList(): Promise<SeriesSummary[]> {
	const { data } = await serverHttp.get<SeriesSummary[]>('/sonarr/series');
	return data;
}

export async function fetchSeriesDetail(seriesId: number): Promise<SeriesDetail> {
	const { data } = await serverHttp.get<SeriesDetail>(`/sonarr/series/${seriesId}`);
	return data;
}

export async function fetchSeriesQueue(seriesId: number): Promise<EpisodeDownload[]> {
	const { data } = await serverHttp.get<EpisodeDownload[]>(`/sonarr/series/${seriesId}/queue`);
	return data;
}

export async function fetchSonarrStatus(): Promise<SonarrStatus> {
	const { data } = await serverHttp.get<SonarrStatus>('/sonarr/status');
	return data;
}

/** Served by server/ from Sonarr's local cover, cached for a day by the browser. */
export function seriesPosterUrl(seriesId: number): string {
	return `/api/sonarr/series/${seriesId}/poster`;
}

export async function fetchLanguageMode(seriesId: number): Promise<SeriesLanguageMode> {
	const { data } = await serverHttp.get<SeriesLanguageMode>(`/language-mode/series/${seriesId}`);
	return data;
}

/** Changes the Sonarr profile and the Lingarr mark; resolves to the saved state. */
export async function setLanguageMode(seriesId: number, mode: LanguageMode): Promise<SeriesLanguageMode> {
	const { data } = await serverHttp.put<SeriesLanguageMode>(`/language-mode/series/${seriesId}`, { mode });
	return data;
}

export async function fetchSeriesSubtitles(seriesId: number): Promise<SeriesSubtitles> {
	const { data } = await serverHttp.get<SeriesSubtitles>(`/episode-subtitles/series/${seriesId}`);
	return data;
}

/** Lingarr only queues it, so the subtitle arrives later. */
export async function translateEpisode(seriesId: number, episodeId: number): Promise<void> {
	await serverHttp.post(`/episode-subtitles/series/${seriesId}/episodes/${episodeId}/translate`);
}

export async function setEpisodesMonitored(episodeIds: number[], monitored: boolean): Promise<void> {
	await serverHttp.put('/sonarr/episodes/monitor', { episodeIds, monitored });
}

export async function setSeasonMonitored(seriesId: number, seasonNumber: number, monitored: boolean): Promise<void> {
	await serverHttp.put(`/sonarr/series/${seriesId}/seasons/${seasonNumber}/monitor`, { monitored });
}

export async function searchEpisode(episodeId: number): Promise<void> {
	await serverHttp.post(`/sonarr/episodes/${episodeId}/search`);
}

export async function searchSeason(seriesId: number, seasonNumber: number): Promise<void> {
	await serverHttp.post(`/sonarr/series/${seriesId}/seasons/${seasonNumber}/search`);
}

/** Unless `keepMonitored`, Sonarr also stops monitoring the episodes of the file. */
export async function deleteEpisodeFile(episodeId: number, keepMonitored: boolean): Promise<void> {
	await serverHttp.delete(`/sonarr/episodes/${episodeId}/file`, { params: { keepMonitored } });
}

export async function deleteSeasonFiles(seriesId: number, seasonNumber: number, keepMonitored: boolean): Promise<void> {
	await serverHttp.delete(`/sonarr/series/${seriesId}/seasons/${seasonNumber}/files`, { params: { keepMonitored } });
}

/** Files included, and import lists do not add the series back. */
export async function deleteSeries(seriesId: number): Promise<void> {
	await serverHttp.delete(`/sonarr/series/${seriesId}`);
}

export async function fetchReleases(query: ReleaseQuery): Promise<ReleaseSummary[]> {
	const { data } = await serverHttp.get<ReleaseSummary[]>('/sonarr/releases', { params: query });
	return data;
}

/** With `translate` the episode becomes an "Episódio com tradução". */
export async function grabRelease(release: { guid: string; indexerId: number; translate?: EpisodeToTranslate }): Promise<void> {
	await serverHttp.post('/sonarr/releases', release);
}

export async function lookupSeries(term: string): Promise<SeriesLookupResult[]> {
	const { data } = await serverHttp.get<SeriesLookupResult[]>('/sonarr/lookup', { params: { term } });
	return data;
}

export async function fetchAddOptions(): Promise<AddOptions> {
	const { data } = await serverHttp.get<AddOptions>('/sonarr/add-options');
	return data;
}

/** Resolves even when the translation mark failed: then `warning` says why. */
export async function addSeries(input: AddSeriesInput): Promise<AddedSeries> {
	const { data } = await serverHttp.post<AddedSeries>('/sonarr/series', input);
	return data;
}

export async function fetchMissing(page: number, { name, onlyWithoutRelease, sort }: MissingFilters): Promise<MissingPage> {
	const params = { page, ...(name && { nome: name }), ...(onlyWithoutRelease && { semLancamento: 1 }), ...(sort && { ordem: sort }) };
	const { data } = await serverHttp.get<MissingPage>('/sonarr/missing', { params });
	return data;
}

export async function searchEpisodes(episodeIds: number[]): Promise<void> {
	await serverHttp.post('/sonarr/episodes/search', { episodeIds });
}

export async function searchAllMissing(): Promise<void> {
	await serverHttp.post('/sonarr/missing/search');
}

export async function fetchStuckDownloads(): Promise<StuckDownload[]> {
	const { data } = await serverHttp.get<StuckDownload[]>('/sonarr/import/queue');
	return data;
}

export async function fetchImportFiles(source: ImportFileSource): Promise<ImportCandidate[]> {
	const { data } = await serverHttp.get<ImportCandidate[]>('/sonarr/import/files', { params: source });
	return data;
}

/** Resolves to the id of the ManualImport command, to poll with fetchCommandState. */
export async function startManualImport(source: ImportFileSource, files: ImportChoice[]): Promise<number> {
	const body = 'downloadId' in source ? { downloadId: source.downloadId, files } : { source: 'upload', files };
	const { data } = await serverHttp.post<{ commandId: number }>('/sonarr/import', body);
	return data.commandId;
}

export async function fetchCommandState(commandId: number): Promise<CommandStatus> {
	const { data } = await serverHttp.get<CommandStatus>(`/sonarr/commands/${commandId}`);
	return data;
}

export async function fetchUploads(): Promise<UploadedFile[]> {
	const { data } = await serverHttp.get<UploadedFile[]>('/sonarr/uploads');
	return data;
}

/**
 * Sends one file as the raw body; `onProgress` gets 0-100.
 * @example await uploadFile(file, (percent) => setPercent(percent))
 */
export async function uploadFile(file: File, onProgress: (percent: number) => void): Promise<void> {
	await serverHttp.put(`/sonarr/uploads/${encodeURIComponent(file.name)}`, file, {
		headers: { 'Content-Type': 'application/octet-stream' },
		onUploadProgress: (event) => onProgress(event.total ? Math.round((event.loaded / event.total) * 100) : 0)
	});
}

export async function deleteUpload(name: string): Promise<void> {
	await serverHttp.delete(`/sonarr/uploads/${encodeURIComponent(name)}`);
}

export async function fetchCalendar(query: CalendarQuery): Promise<CalendarItem[]> {
	const { data } = await serverHttp.get<CalendarItem[]>('/sonarr/calendar', { params: query });
	return data;
}
