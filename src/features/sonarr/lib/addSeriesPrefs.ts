import type { AddOptions, LanguageMode, MonitorOption, Resolution } from '../services/types';
import { LANGUAGE_MODE_OPTIONS, RESOLUTION_OPTIONS } from './languageMode';
import { MONITOR_OPTIONS } from './seriesType';

/** The slice of Web Storage this module uses, so tests pass an in-memory one. */
export interface PrefsStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

interface CommonPrefs {
	rootFolderPath: string;
	monitor: MonitorOption;
	searchForMissingEpisodes: boolean;
}

interface ProfileChoice {
	resolution: Resolution;
	languageMode: LanguageMode;
}

export interface AddSeriesPrefs extends CommonPrefs, ProfileChoice {}

/** Saved by the form from when it asked for a Sonarr profile instead of a resolution and a mode. */
interface ProfileIdPrefs extends CommonPrefs {
	qualityProfileId: number;
}

export type SavedAddSeriesPrefs = AddSeriesPrefs | ProfileIdPrefs;

export const ADD_SERIES_PREFS_KEY = 'sonarr.addSeries.prefs';

const DEFAULT_PROFILE: ProfileChoice = { resolution: 'any', languageMode: 'subtitled' };

const isOptionOf = (options: { value: string }[], value: unknown): boolean => options.some((option) => option.value === value);

function isSavedPrefs(value: unknown): value is SavedAddSeriesPrefs {
	const prefs = value as Partial<AddSeriesPrefs & ProfileIdPrefs> | null;
	const hasProfile = typeof prefs?.qualityProfileId === 'number'
		|| (isOptionOf(RESOLUTION_OPTIONS, prefs?.resolution) && isOptionOf(LANGUAGE_MODE_OPTIONS, prefs?.languageMode));
	return hasProfile && typeof prefs?.rootFolderPath === 'string'
		&& isOptionOf(MONITOR_OPTIONS, prefs.monitor) && typeof prefs.searchForMissingEpisodes === 'boolean';
}

/** Private windows and blocked site data make localStorage throw; then nothing is remembered. */
export function browserPrefsStorage(): PrefsStorage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

/**
 * The last choices, or null when nothing valid was saved or storage is unavailable.
 * @example readAddSeriesPrefs(browserPrefsStorage())
 */
export function readAddSeriesPrefs(storage: PrefsStorage | null): SavedAddSeriesPrefs | null {
	try {
		const parsed: unknown = JSON.parse(storage?.getItem(ADD_SERIES_PREFS_KEY) ?? 'null');
		return isSavedPrefs(parsed) ? parsed : null;
	} catch {
		return null;
	}
}

/** Best effort: a full or blocked storage only means the next form starts from the defaults. */
export function writeAddSeriesPrefs(storage: PrefsStorage | null, prefs: AddSeriesPrefs): void {
	try {
		storage?.setItem(ADD_SERIES_PREFS_KEY, JSON.stringify(prefs));
	} catch {
		// nothing to do: the defaults apply next time
	}
}

/** An old profile id becomes what that profile means; one that is gone or has no mode becomes the default. */
function profileChoiceOf(prefs: SavedAddSeriesPrefs | null, { languageProfiles }: AddOptions): ProfileChoice {
	if (!prefs) return DEFAULT_PROFILE;
	const choice = 'qualityProfileId' in prefs ? languageProfiles.find(({ id }) => id === prefs.qualityProfileId) : prefs;
	if (!choice) return DEFAULT_PROFILE;
	return { resolution: choice.resolution, languageMode: choice.languageMode };
}

/**
 * Form start values: the saved choices, else any resolution with pt-BR subtitles; a folder gone from Sonarr
 * falls back to the first one (decision A3).
 * @example resolveAddSeriesDefaults(null, options).monitor // 'all'
 */
export function resolveAddSeriesDefaults(prefs: SavedAddSeriesPrefs | null, options: AddOptions): AddSeriesPrefs {
	const hasFolder = options.rootFolders.some((folder) => folder.path === prefs?.rootFolderPath);
	return {
		...profileChoiceOf(prefs, options),
		rootFolderPath: hasFolder && prefs ? prefs.rootFolderPath : (options.rootFolders[0]?.path ?? ''),
		monitor: prefs?.monitor ?? 'all',
		searchForMissingEpisodes: prefs?.searchForMissingEpisodes ?? true
	};
}
