import { Button } from '../../../components/ui/Button';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { Table, Th } from '../../../components/ui/Table';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useDownloadsOverview } from '../hooks/useDownloadsOverview';
import { describeStop } from '../lib/describeStop';
import type { DownloadsOverview, OverviewItem, StoppedSeries } from '../services/types';
import { DownloadRow } from './DownloadRow';
import { SeriesTitleLink } from './SeriesTitleLink';
import { SiteStateCard } from './SiteStateCard';

/** The server lets an import that already started end. */
const canStop = ({ state }: OverviewItem) => state === 'queued' || state === 'downloading' || state === 'converting';

function StoppedSeriesList({ series }: { series: StoppedSeries[] }) {
	return (
		<section className='space-y-2'>
			<h2 id='stopped-series-heading' className='text-sm font-semibold text-text'>Séries paradas</h2>
			<ul aria-labelledby='stopped-series-heading' className='divide-y divide-border rounded-lg border border-border bg-surface shadow-raised'>
				{series.map((stopped) => (
					<li key={stopped.seriesId} className='px-3 py-2 text-sm'>
						<SeriesTitleLink seriesId={stopped.seriesId} seriesTitle={stopped.seriesTitle} />
						<p className='text-xs text-warning'>{describeStop(stopped)}</p>
					</li>
				))}
			</ul>
		</section>
	);
}

function Overview({ sources, items, stoppedSeries }: DownloadsOverview) {
	const cancelIds = new Set(items.filter(canStop).filter((item, index, all) => all.findIndex(({ seriesId }) => seriesId === item.seriesId) === index).map(({ episodeId }) => episodeId));
	return (
		<>
			<ul aria-label='Fontes' className='space-y-2'>
				{sources.map((state) => <li key={state.source}><SiteStateCard state={state} /></li>)}
			</ul>
			{items.length === 0 ? (
				<p className='text-sm text-text-muted'>Nenhum download na fila.</p>
			) : (
				<Table aria-label='Downloads dublados'>
					<thead>
						<tr><Th>Série</Th><Th>Episódio</Th><Th>Fonte</Th><Th>Etapa</Th><Th><span className='sr-only'>Ações</span></Th></tr>
					</thead>
					<tbody>
						{items.map((item) => <DownloadRow key={item.episodeId} item={item} canCancel={cancelIds.has(item.episodeId)} />)}
					</tbody>
				</Table>
			)}
			{stoppedSeries.length > 0 && <StoppedSeriesList series={stoppedSeries} />}
		</>
	);
}

/**
 * The dubbed downloads of the whole server: the state of each source, the queue and the series that stopped.
 * @example <DownloadsPanel />
 */
export function DownloadsPanel() {
	const { data, error, isPending, isFetching, refetch } = useDownloadsOverview();
	return (
		<div className='space-y-4'>
			<div className='flex items-center justify-between'>
				<p className='text-xs text-text-muted'>Episódios dublados de todas as séries, um de cada vez</p>
				<Button size='sm' variant='ghost' disabled={isPending && isFetching} onClick={() => void refetch()}>Atualizar</Button>
			</div>
			{isPending && <p className='text-sm text-text-muted'>Carregando downloads…</p>}
			{error && <ErrorMessage message={getApiErrorMessage(error)} />}
			{data && <Overview {...data} />}
		</div>
	);
}
