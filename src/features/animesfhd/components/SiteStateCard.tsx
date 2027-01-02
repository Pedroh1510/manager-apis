import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import { formatBlockEnd } from '../lib/describeBlock';
import type { DownloadsOverview } from '../services/types';

function describeState({ state, until }: DownloadsOverview['site']): string {
	if (state === 'normal') return 'Normal';
	const end = until === null ? '' : ` até ${formatBlockEnd(until)}`;
	return `${state === 'paused' ? 'Pausado' : 'Teto diário atingido'}${end}`;
}

/**
 * Whether the site may be asked now, until when not and why, and the use of the day.
 * @example <SiteStateCard site={data.site} daily={data.daily} />
 */
export function SiteStateCard({ site, daily }: Pick<DownloadsOverview, 'site' | 'daily'>) {
	return (
		<Card padding='sm' className='flex flex-wrap items-center gap-x-3 gap-y-1'>
			<Badge variant={site.state === 'normal' ? 'success' : 'warning'}>{describeState(site)}</Badge>
			{site.reason && <span className='text-xs text-text-muted'>{site.reason}</span>}
			<span className='ml-auto text-xs tabular-nums text-text-muted'>{`${daily.used} de ${daily.limit} vídeos hoje`}</span>
		</Card>
	);
}
