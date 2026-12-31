import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { useSeriesActions } from '../../sonarr/hooks/useSeriesActions';
import type { SonarrSituation as Situation } from '../services/types';

function MonitorSeasonButton({ seriesId, seasonNumber }: { seriesId: number; seasonNumber: number }) {
	const { toggleMonitored, busyMonitorKey } = useSeriesActions(seriesId);
	return (
		<Button size='sm' disabled={busyMonitorKey !== null} onClick={() => toggleMonitored({ kind: 'season', seasonNumber }, true)}>
			Monitorar T{seasonNumber}
		</Button>
	);
}

/**
 * The badge of an anime found in Sonarr, with the monitor button when its season is not monitored.
 * @example <SonarrSituation situation={{ kind: 'seasonUnmonitored', seriesId: 7, seasonNumber: 2 }} />
 */
export function SonarrSituation({ situation }: { situation: Situation }) {
	if (situation.kind === 'inSonarr') return <div><Badge variant='success'>No Sonarr</Badge></div>;
	if (situation.kind === 'probable') return <div><Badge variant='neutral'>No Sonarr?</Badge></div>;
	const { kind, seriesId, seasonNumber } = situation;
	if (kind === 'seasonUnlisted') return <div><Badge variant='neutral'>{`Série no Sonarr · T${seasonNumber} ainda não listada`}</Badge></div>;
	return (
		<div className='space-y-1.5'>
			<Badge variant='warning'>{`Série no Sonarr · T${seasonNumber} não monitorada`}</Badge>
			<MonitorSeasonButton seriesId={seriesId} seasonNumber={seasonNumber} />
		</div>
	);
}
