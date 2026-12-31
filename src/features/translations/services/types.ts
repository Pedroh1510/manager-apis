interface QueueItem {
	/** Lingarr request id */
	id: number;
	/** `Show - S01E02 - Episode` */
	title: string;
	/** Sonarr id; null when the episode is no longer in Lingarr. */
	seriesId: number | null;
}

export interface QueuedTranslation extends QueueItem {
	createdAt: string;
}

export interface RunningTranslation extends QueueItem {
	startedAt: string;
	/** null when Lingarr could not tell; it never says how many lines there are in total. */
	translatedLines: number | null;
}

export interface FailedTranslation extends QueueItem {
	failedAt: string;
	reason: string | null;
}

export interface CompletedTranslation extends QueueItem {
	completedAt: string;
}

/** `GET /api/translations` */
export interface TranslationQueue {
	queued: QueuedTranslation[];
	translating: RunningTranslation[];
	failed: FailedTranslation[];
	/** The newest of `completedTotal`. */
	completed: CompletedTranslation[];
	completedTotal: number;
	completedLastWeek: number;
}

/** `GET /api/translations/translator` */
export interface TranslatorStatus {
	state: 'online' | 'offline' | 'not_configured';
	model: string;
	hasModel: boolean;
	/** Why it is offline. */
	reason: string | null;
}

export type SeriesTranslation = 'translating' | 'translated';

/** `GET /api/translations/series` item; a series without a badge is left out. */
export interface SeriesTranslationState {
	seriesId: number;
	state: SeriesTranslation;
}

/** `GET /api/translations/nothing-to-translate` item: an imported file without an English subtitle. */
export interface NothingToTranslate {
	/** Sonarr episode file id */
	id: number;
	seriesId: number;
	/** `Show - S01E02` */
	title: string;
	release: string;
	/** `half_done`: the replacement started and the server is still finishing it. */
	action: 'replaced' | 'kept' | 'half_done';
	/** Why, in pt-BR. */
	reason: string;
	checkedAt: string;
}
