export type EpisodeState = 'downloaded' | 'missing' | 'unaired' | 'tba';

/** `GET /api/sonarr/series` item */
export interface SeriesSummary {
	id: number;
	title: string;
	alternateTitles: string[];
	year: number;
	/** `continuing`, `ended`, `upcoming` or whatever Sonarr sends */
	status: string;
	network: string;
	episodeFileCount: number;
	/** monitored episodes that already aired */
	episodeCount: number;
	/** bytes; 0 without files */
	sizeOnDisk: number;
	/** ISO date the series was added to Sonarr; empty when unknown */
	added: string;
}

export interface EpisodeDetail {
	id: number;
	episodeNumber: number;
	title: string;
	airDateUtc: string | null;
	state: EpisodeState;
	monitored: boolean;
	/** Episodes of a double episode share the same file. */
	file: { id: number; size: number } | null;
}

export interface SeasonDetail {
	seasonNumber: number;
	/** Sonarr's season flag: whether future episodes of it get monitored */
	monitored: boolean;
	episodeFileCount: number;
	episodeCount: number;
	episodes: EpisodeDetail[];
}

export type DownloadState = 'downloading' | 'queued' | 'importing';

/** `GET /api/sonarr/series/:id/queue` item: an episode in Sonarr's download queue */
export interface EpisodeDownload {
	episodeId: number;
	state: DownloadState;
	/** 0-100, whole */
	progress: number;
}

export type LanguageMode = 'subtitled' | 'translated' | 'dubbed';

/** Any quality, or only 720p and 1080p. */
export type Resolution = 'any' | 'hd';

/** `GET` and `PUT /api/language-mode/series/:id` */
export interface SeriesLanguageMode {
	/** null when the Sonarr profile of the series maps to no mode; `warning` says which one. */
	mode: LanguageMode | null;
	warning: string | null;
	/** Saving the same mode again may clear the warning. */
	canRetry: boolean;
}

export type EnglishSubtitleState = 'embedded' | 'external' | 'none';
export type PortugueseSubtitleState = EnglishSubtitleState | 'translating' | 'queued' | 'failed';

/** "Legendas do episódio" of an episode that has a file */
export interface EpisodeSubtitles {
	episodeId: number;
	pt: PortugueseSubtitleState;
	en: EnglishSubtitleState;
	/** ISO 639 codes, without repeats; `und` when a subtitle does not say its language. */
	others: string[];
	canTranslate: boolean;
}

export interface SubtitleSummary {
	withPortuguese: number;
	/** Episodes that have a file. */
	total: number;
	/** null outside the "Legenda EN + tradução" mode. */
	nothingToTranslate: number | null;
}

/** `GET /api/episode-subtitles/series/:id` */
export interface SeriesSubtitles {
	episodes: EpisodeSubtitles[];
	summary: SubtitleSummary;
	/** What the server could not read. */
	warnings: string[];
}

/** One alternate name across its seasons; `seasonNumbers: []` means the whole series. */
export interface AlternateTitle {
	title: string;
	seasonNumbers: number[];
}

/** `GET /api/sonarr/series/:id` */
export interface SeriesDetail extends Omit<SeriesSummary, 'alternateTitles' | 'added'> {
	/** TheTVDB id; null when Sonarr omits it */
	tvdbId: number | null;
	/** `tt<number>`; null when Sonarr does not know it */
	imdbId: string | null;
	alternateTitles: AlternateTitle[];
	overview: string;
	seasons: SeasonDetail[];
}

/** `GET /api/sonarr/status` */
export interface SonarrStatus {
	version: string;
	health: { type: string; message: string }[];
	queueCount: number;
	rootFolders: { path: string; freeSpace: number }[];
}

/** `GET /api/sonarr/releases` item; approved ones come first. */
export interface ReleaseSummary {
	guid: string;
	indexerId: number;
	title: string;
	indexer: string;
	quality: string;
	size: number;
	seeders: number | null;
	leechers: number | null;
	ageHours: number;
	approved: boolean;
	rejections: string[];
}

/** One episode, or one season of a series. */
export type ReleaseQuery = { episodeId: number } | { seriesId: number; seasonNumber: number };

/** The episode of an "Episódio com tradução": translated by Lingarr once it is imported. */
export interface EpisodeToTranslate {
	seriesId: number;
	episodeId: number;
}

/** What the releases drawer searches for. */
export interface ReleaseSearch {
	query: ReleaseQuery;
	/** e.g. `S01E03` */
	subject: string;
	/** Only the releases with Legenda EN show, and the chosen one is translated. */
	translate?: EpisodeToTranslate;
}

/** `GET /api/sonarr/lookup` item; `seriesId` is set when the series is already in the library */
export interface SeriesLookupResult {
	tvdbId: number;
	title: string;
	/** 0 when unknown */
	year: number;
	/** `continuing`, `ended` or `upcoming` */
	status: string;
	/** By genre, or listed as anime by the server. */
	isAnimation: boolean;
	network: string | null;
	overview: string | null;
	genres: string[];
	remotePoster: string | null;
	seriesId: number | null;
}

export type SeriesType = 'standard' | 'anime' | 'daily';

export type MonitorOption = 'all' | 'future' | 'none' | 'firstSeason' | 'lastSeason';

/** `GET /api/sonarr/add-options` */
export interface AddOptions {
	/** What each Sonarr profile means; the form offers no profile, only converts preferences saved with one. */
	languageProfiles: { id: number; resolution: Resolution; languageMode: LanguageMode }[];
	rootFolders: { path: string; freeSpace: number }[];
}

/** `POST /api/sonarr/series` body */
export interface AddSeriesInput {
	tvdbId: number;
	resolution: Resolution;
	languageMode: LanguageMode;
	rootFolderPath: string;
	seriesType: SeriesType;
	monitor: MonitorOption;
	searchForMissingEpisodes: boolean;
}

/** Answer of `POST /api/sonarr/series` */
export interface AddedSeries {
	id: number;
	/** Why the series, already added, is not marked for translation. */
	warning: string | null;
	/** The server keeps trying to mark it by itself. */
	willRetry: boolean;
}

export interface MissingEpisode {
	episodeId: number;
	seriesId: number;
	seriesTitle: string;
	seasonNumber: number;
	episodeNumber: number;
	title: string;
	airDateUtc: string | null;
	/** null when Sonarr never searched it */
	lastSearchTime: string | null;
	/** "Sem lançamento" of the glossary, decided by the server */
	isWithoutRelease: boolean;
}

/** `ordem` of the missing list; empty is Sonarr's own order, newest air date first. */
export type MissingSort = '' | 'busca-recente' | 'busca-antiga';

export interface MissingFilters {
	/** Keeps only the series whose title contains it; empty means every series. */
	name: string;
	onlyWithoutRelease: boolean;
	sort: MissingSort;
}

/** `GET /api/sonarr/missing` */
export interface MissingPage {
	page: number;
	pageSize: number;
	totalRecords: number;
	records: MissingEpisode[];
	/** Only with a filter: every episode that matches, whatever the page. */
	filteredEpisodeIds?: number[];
}

/** `GET /api/sonarr/import/queue` item: a download Sonarr holds for a manual import */
export interface StuckDownload {
	downloadId: string;
	title: string;
	seriesTitle: string | null;
	state: string;
	messages: string[];
	size: number;
}

export interface EpisodeRef {
	id: number;
	seasonNumber: number;
	episodeNumber: number;
}

/** `GET /api/sonarr/import/files` item */
export interface ImportCandidate {
	path: string;
	relativePath: string;
	size: number;
	seriesId: number | null;
	seriesTitle: string | null;
	episodes: EpisodeRef[];
	quality: string;
	languages: string[];
	releaseGroup: string | null;
	rejections: string[];
}

/** One file of `POST /api/sonarr/import` */
export interface ImportChoice {
	path: string;
	seriesId: number;
	episodeIds: number[];
}

/** `GET /api/sonarr/commands/:id` */
export interface CommandStatus {
	state: 'pending' | 'completed' | 'failed';
	message: string | null;
}

/** Where a manual import reads its files: a stuck download, or the upload folder (optionally parsed against one series). */
export type ImportFileSource = { downloadId: string } | { source: 'upload'; seriesId?: number };

/** `GET /api/sonarr/uploads` item */
export interface UploadedFile {
	name: string;
	size: number;
	modifiedAt: string;
}

export type CalendarStatus = 'downloaded' | 'missing' | 'unaired' | 'unmonitored';

/** `GET /api/sonarr/calendar` item; always has an air date. */
export interface CalendarItem {
	episodeId: number;
	seriesId: number;
	seriesTitle: string;
	seasonNumber: number;
	episodeNumber: number;
	title: string;
	airDateUtc: string;
	status: CalendarStatus;
}

export interface CalendarQuery {
	start: string;
	end: string;
	unmonitored: boolean;
}
