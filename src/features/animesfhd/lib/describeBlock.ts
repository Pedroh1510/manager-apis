import type { DubbedSource, SiteBlock } from '../services/types';
import { SOURCE_NAMES } from './sources';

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
 * The notice of a block of one source.
 * @example describeBlock('animesfhd', block) // 'AnimesFHD recusou; tente depois de 14:55'
 */
export function describeBlock(source: DubbedSource, { reason, until }: SiteBlock): string {
	if (reason === 'dailyLimit') return `Teto diário do ${SOURCE_NAMES[source]} atingido`;
	return `${SOURCE_NAMES[source]} recusou; tente depois de ${formatBlockEnd(until)}`;
}
