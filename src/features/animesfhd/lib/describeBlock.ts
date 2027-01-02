import type { SiteBlock } from '../services/types';

const CLOCK = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });

/**
 * The notice of a block, with the day only when it does not end today.
 * @example describeBlock(block) // 'AnimesFHD recusou; tente depois de 14:55'
 */
export function describeBlock({ reason, until }: SiteBlock): string {
	if (reason === 'dailyLimit') return 'Teto diário do AnimesFHD atingido';
	const end = new Date(until);
	const isToday = end.toDateString() === new Date().toDateString();
	return `AnimesFHD recusou; tente depois de ${CLOCK.format(end)}${isToday ? '' : ` de ${DAY.format(end)}`}`;
}
