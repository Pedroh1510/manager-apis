import type { EpisodeDownload, EpisodeState, MissingEpisode } from '../services/types';

const BYTES_PER_MIB = 1024 ** 2;
const BYTES_PER_GIB = 1024 ** 3;

const SERIES_STATUS: Record<string, string> = { continuing: 'Continuando', ended: 'Encerrada', upcoming: 'Em breve' };
const EPISODE_STATE: Record<EpisodeState, string> = {
	downloaded: 'Baixado',
	missing: 'Faltando',
	unaired: 'Não exibido',
	tba: 'Sem data'
};
const SPECIALS_SEASON = 0;
const HEALTH_TYPE: Record<string, string> = { warning: 'Aviso', error: 'Erro' };

/**
 * @example formatBytes(1610612736) // '1.5 GB'
 */
export function formatBytes(bytes: number): string {
	if (bytes >= BYTES_PER_GIB) return `${(bytes / BYTES_PER_GIB).toFixed(1)} GB`;
	return `${Math.round(bytes / BYTES_PER_MIB)} MB`;
}

/**
 * @example formatEpisodeCode(1, 3) // 'S01E03'
 */
export function formatEpisodeCode(seasonNumber: number, episodeNumber: number): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	return `S${pad(seasonNumber)}E${pad(episodeNumber)}`;
}

/** @example seasonLabel(0) // 'Especiais' */
export function seasonLabel(seasonNumber: number): string {
	return seasonNumber === SPECIALS_SEASON ? 'Especiais' : `Temporada ${seasonNumber}`;
}

/**
 * Names a missing episode across series, e.g. in button labels.
 * @example missingSubject(wireFinale) // 'The Wire S05E10'
 */
export function missingSubject(episode: MissingEpisode): string {
	return `${episode.seriesTitle} ${formatEpisodeCode(episode.seasonNumber, episode.episodeNumber)}`;
}

/** Unknown Sonarr values pass through so a new status is visible rather than hidden. */
export function seriesStatusLabel(status: string): string {
	return SERIES_STATUS[status] ?? status;
}

export function episodeStateLabel(state: EpisodeState): string {
	return EPISODE_STATE[state];
}

/** @example downloadLabel({ episodeId: 11, state: 'downloading', progress: 62 }) // 'Baixando 62%' */
export function downloadLabel({ state, progress }: EpisodeDownload): string {
	if (state === 'downloading') return `Baixando ${progress}%`;
	return state === 'importing' ? 'Importando' : 'Na fila';
}

export function healthTypeLabel(type: string): string {
	return HEALTH_TYPE[type] ?? type;
}

/**
 * Poster fallback: first letter of the first two words.
 * @example initialsOf('The Wire') // 'TW'
 */
export function initialsOf(title: string): string {
	return title.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('');
}

const MS_PER_DAY = 86_400_000;

/**
 * Calendar days in the viewer's timezone, so a search late yesterday is not "hoje".
 * @example formatLastSearch('2026-12-29T12:00:00Z', new Date('2027-01-01T12:00:00Z')) // 'buscado há 3 dias'
 */
export function formatLastSearch(iso: string, now: Date): string {
	const midnightOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
	// Rounded, because a day with a clock change does not have 24 h.
	const days = Math.round((midnightOf(now) - midnightOf(new Date(iso))) / MS_PER_DAY);
	if (days <= 0) return 'buscado hoje';
	return `buscado há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

const HOURS_PER_DAY = 24;
const DAYS_FROM_HOURS = 48;

/**
 * Release age as Sonarr shows it: whole hours under two days, whole days after.
 * @example formatAge(30.5) // '30h'
 */
export function formatAge(ageHours: number): string {
	if (ageHours < DAYS_FROM_HOURS) return `${Math.floor(ageHours)}h`;
	return `${Math.floor(ageHours / HOURS_PER_DAY)}d`;
}
