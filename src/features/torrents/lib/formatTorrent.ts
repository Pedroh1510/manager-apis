const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_DAY = 86400;
const MS_PER_SECOND = 1000;
const BYTES_PER_KIB = 1024;
const BYTES_PER_MIB = 1024 * 1024;

/**
 * Coarsest useful unit: hours+minutes, minutes, or seconds; `—` when qBittorrent has no estimate.
 * @example formatEta(5400) // '1h 30min'
 */
export function formatEta(seconds: number | null): string {
	if (seconds === null) return '—';
	if (seconds >= SECONDS_PER_HOUR) {
		const minutes = Math.floor((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
		return `${Math.floor(seconds / SECONDS_PER_HOUR)}h ${minutes}min`;
	}
	if (seconds >= SECONDS_PER_MINUTE) return `${Math.floor(seconds / SECONDS_PER_MINUTE)}min`;
	return `${seconds}s`;
}

/**
 * @example formatSpeed(2621440) // '2.5 MB/s'
 */
export function formatSpeed(bytesPerSecond: number): string {
	if (bytesPerSecond >= BYTES_PER_MIB) return `${(bytesPerSecond / BYTES_PER_MIB).toFixed(1)} MB/s`;
	return `${Math.round(bytesPerSecond / BYTES_PER_KIB)} KB/s`;
}

/**
 * @example formatProgress(0.456) // '46%'
 */
export function formatProgress(fraction: number): string {
	return `${Math.round(fraction * 100)}%`;
}

/**
 * Coarsest whole unit since the torrent was added, in pt-BR; under a minute (or clock skew) reads as now.
 * @example formatAge(addedOn, Date.now()) // 'há 3 min', 'há 3 h', 'há 2 dias'
 */
export function formatAge(addedOnSeconds: number, nowMs: number): string {
	const elapsed = Math.floor(nowMs / MS_PER_SECOND - addedOnSeconds);
	if (elapsed < SECONDS_PER_MINUTE) return 'agora';
	if (elapsed < SECONDS_PER_HOUR) return `há ${Math.floor(elapsed / SECONDS_PER_MINUTE)} min`;
	if (elapsed < SECONDS_PER_DAY) return `há ${Math.floor(elapsed / SECONDS_PER_HOUR)} h`;
	const days = Math.floor(elapsed / SECONDS_PER_DAY);
	return `há ${days} ${days === 1 ? 'dia' : 'dias'}`;
}

const ADDED_DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });
const ADDED_TIME = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short' });

/**
 * Absolute local date and time for the age tooltip.
 * @example formatAddedAt(addedOn) // '16/12/2026 14:32'
 */
export function formatAddedAt(addedOnSeconds: number): string {
	const date = new Date(addedOnSeconds * MS_PER_SECOND);
	return `${ADDED_DATE.format(date)} ${ADDED_TIME.format(date)}`;
}
