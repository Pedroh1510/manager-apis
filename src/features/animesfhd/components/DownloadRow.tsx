import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Td } from '../../../components/ui/Table';
import { formatEpisodeCode } from '../../sonarr/lib/formatSeries';
import { useSiteDownloadActions } from '../hooks/useSiteDownloads';
import { describeStage } from '../lib/describeStage';
import { seriesName } from '../lib/seriesName';
import { SOURCE_NAMES } from '../lib/sources';
import type { OverviewItem } from '../services/types';
import { SeriesTitleLink } from './SeriesTitleLink';

function Stage({ item }: { item: OverviewItem }) {
	const { state, message } = item;
	if (state === 'refused' || state === 'failed')
		return (
			<div className='flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5'>
				<Badge variant='danger'>{state === 'refused' ? 'Recusado' : 'Falhou'}</Badge>
				<span className='text-xs text-danger'>{message}</span>
			</div>
		);
	if (state === 'unavailable')
		return (
			<div className='flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5'>
				<Badge variant='neutral'>Sem dublado</Badge>
				<span className='text-xs text-text-muted'>{message}</span>
			</div>
		);
	const stage = describeStage(item);
	return <Badge variant={state === 'queued' ? 'neutral' : 'warning'}>{stage[0].toUpperCase() + stage.slice(1)}</Badge>;
}

function CancelButton({ item }: { item: OverviewItem }) {
	const { stop, isStopping } = useSiteDownloadActions(item.seriesId);
	return (
		<Button size='sm' disabled={isStopping} aria-label={`Cancelar série ${seriesName(item)}`} onClick={stop}>
			Cancelar série
		</Button>
	);
}

/**
 * An episode of the queue. "Cancelar série" stops all of the series, so only one row of each has it.
 * @example <DownloadRow item={item} canCancel />
 */
export function DownloadRow({ item, canCancel }: { item: OverviewItem; canCancel: boolean }) {
	const { episode, episodeId } = item;
	return (
		<tr>
			<Td><SeriesTitleLink seriesId={item.seriesId} seriesTitle={item.seriesTitle} /></Td>
			<Td>
				{episode ? (
					<>
						<span className='mr-2 font-mono text-xs text-text-muted'>{formatEpisodeCode(episode.seasonNumber, episode.episodeNumber)}</span>
						<span>{episode.title}</span>
					</>
				) : `Episódio de id ${episodeId}`}
			</Td>
			<Td className='text-text-muted'>{SOURCE_NAMES[item.source]}</Td>
			<Td><Stage item={item} /></Td>
			<Td className='whitespace-nowrap text-right'>{canCancel && <CancelButton item={item} />}</Td>
		</tr>
	);
}
