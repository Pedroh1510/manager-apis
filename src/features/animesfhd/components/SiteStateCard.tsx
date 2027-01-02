import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import { formatBlockEnd } from '../lib/describeBlock';
import { SOURCE_NAMES } from '../lib/sources';
import type { SourceState } from '../services/types';

function describeState({ state, until }: SourceState): string {
	if (state === 'normal') return 'Normal';
	const end = until === null ? '' : ` até ${formatBlockEnd(until)}`;
	return `${state === 'paused' ? 'Pausado' : 'Teto diário atingido'}${end}`;
}

/**
 * Whether a source may be asked now, until when not and why, and the use of the day.
 * @example <SiteStateCard state={data.sources[0]} />
 */
export function SiteStateCard({ state }: { state: SourceState }) {
	const { source, reason, daily } = state;
	return (
		<Card padding='sm' className='flex flex-wrap items-center gap-x-3 gap-y-1'>
			<span className='text-sm font-medium text-text'>{SOURCE_NAMES[source]}</span>
			{source === 'animesfhd' && <span className='text-xs text-text-muted'>reserva</span>}
			<Badge variant={state.state === 'normal' ? 'success' : 'warning'}>{describeState(state)}</Badge>
			{reason && <span className='text-xs text-text-muted'>{reason}</span>}
			<span className='ml-auto text-xs tabular-nums text-text-muted'>{`${daily.used} de ${daily.limit} vídeos hoje`}</span>
		</Card>
	);
}
