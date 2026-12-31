const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const COUNT = new Intl.NumberFormat('pt-BR');

const twoDigits = (value: number) => String(value).padStart(2, '0');

/**
 * The two largest units; a clock slightly ahead of the server never shows negative time.
 * @example formatElapsed(125000) // '2 min 05 s'
 */
export function formatElapsed(ms: number): string {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
	if (minutes === 0) return `${seconds} s`;
	if (minutes < MINUTES_PER_HOUR) return `${minutes} min ${twoDigits(seconds % SECONDS_PER_MINUTE)} s`;
	return `${Math.floor(minutes / MINUTES_PER_HOUR)} h ${twoDigits(minutes % MINUTES_PER_HOUR)} min`;
}

/** @example formatTranslatedLines(1) // '1 linha traduzida' */
export function formatTranslatedLines(count: number): string {
	return count === 1 ? '1 linha traduzida' : `${COUNT.format(count)} linhas traduzidas`;
}
