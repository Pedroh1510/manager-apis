import type { SiteBlock } from '../services/types';

const CLOCK = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });

/**
 * When a block ends, with the day only when it is not today.
 * @example formatBlockEnd(block.until) // '14:55'
 */
export function formatBlockEnd(until: string): string {
	const end = new Date(until);
	const isToday = end.toDateString() === new Date().toDateString();
	return `${CLOCK.format(end)}${isToday ? '' : ` de ${DAY.format(end)}`}`;
}

/**
 * The notice of a block.
 * @example describeBlock(block) // 'AnimesFHD recusou; tente depois de 14:55'
 */
export function describeBlock({ reason, until }: SiteBlock): string {
	if (reason === 'dailyLimit') return 'Teto diário do AnimesFHD atingido';
	return `AnimesFHD recusou; tente depois de ${formatBlockEnd(until)}`;
}
