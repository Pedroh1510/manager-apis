import type { MonitorOption, SeriesLookupResult, SeriesType } from '../services/types';

export const SERIES_TYPE_OPTIONS: { value: SeriesType; label: string }[] = [
	{ value: 'standard', label: 'Padrão' },
	{ value: 'anime', label: 'Anime' },
	{ value: 'daily', label: 'Diário' }
];

export const MONITOR_OPTIONS: { value: MonitorOption; label: string }[] = [
	{ value: 'all', label: 'Todos' },
	{ value: 'future', label: 'Futuros' },
	{ value: 'none', label: 'Nenhum' },
	{ value: 'firstSeason', label: '1ª temporada' },
	{ value: 'lastSeason', label: 'Última temporada' }
];

/**
 * Sonarr's lookup always says `standard`, even for anime; the server's mark is the better hint:
 * the genre says Anime or Animation, or the anime id list has the series.
 * @example suggestSeriesType({ isAnimation: true }) // 'anime'
 */
export function suggestSeriesType({ isAnimation }: Pick<SeriesLookupResult, 'isAnimation'>): SeriesType {
	return isAnimation ? 'anime' : 'standard';
}
