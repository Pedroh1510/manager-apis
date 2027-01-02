/** `GET /api/animesfhd/search` item */
export interface EntrySummary {
	/** `afhd:<number>` */
	id: string;
	name: string;
	/** Empty when the site does not say. */
	year: string;
	isDubbed: boolean;
}

/** One episode of the entry and the one of the series it would become. */
export interface EpisodeMatch {
	number: number;
	siteTitle: string;
	/** null when Sonarr has no such episode. */
	episode: { id: number; seasonNumber: number; episodeNumber: number; title: string } | null;
}

/** `GET /api/animesfhd/series/:id/preview` */
export interface LinkPreview {
	entryId: string;
	name: string;
	isDubbed: boolean;
	matches: EpisodeMatch[];
}

/** "Série no AnimesFHD" */
export interface SeriesLink {
	entryId: string;
	name: string;
}

export type SiteDownloadState = 'queued' | 'downloading' | 'converting' | 'importing' | 'refused' | 'failed';

export interface SiteDownload {
	episodeId: number;
	state: SiteDownloadState;
	/** 0-100 while downloading */
	progress: number | null;
	/** Why it was refused or failed. */
	message: string | null;
}

/** Why nothing is downloaded now, for every series; `until` is an ISO date. */
export interface SiteBlock {
	reason: 'refused' | 'dailyLimit';
	until: string;
	/** The addon itself refused, so the search waits too. */
	blocksSearch: boolean;
}

/** `GET /api/animesfhd/series/:id/downloads` */
export interface SiteDownloads {
	/** An imported episode leaves the list. */
	episodes: SiteDownload[];
	/** A failure of the site or a limit stopped the queue; `remaining` were not asked. */
	stopped: { reason: string; remaining: number } | null;
	blocked: SiteBlock | null;
}

export type DownloadRequest = { episodeId: number } | { allMissing: true };

/** An episode of the queue of the whole server. */
export interface OverviewItem extends SiteDownload {
	seriesId: number;
	/** null, like `episode`, when Sonarr does not answer. */
	seriesTitle: string | null;
	episode: { seasonNumber: number; episodeNumber: number; title: string } | null;
}

export interface StoppedSeries {
	seriesId: number;
	seriesTitle: string | null;
	reason: string;
	/** Episodes that were not asked. */
	remaining: number;
}

/** `GET /api/animesfhd/downloads`, in the order of the queue. */
export interface DownloadsOverview {
	/** `until` (ISO date) and `reason` are null when the site may be asked. */
	site: { state: 'normal' | 'paused' | 'dailyLimit'; until: string | null; reason: string | null };
	/** Videos asked today. */
	daily: { used: number; limit: number };
	items: OverviewItem[];
	stoppedSeries: StoppedSeries[];
}
