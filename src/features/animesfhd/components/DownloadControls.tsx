import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { isInProgress, useFirstSource, useSiteDownloadActions, useSiteDownloads, type DubbedSeries } from '../hooks/useSiteDownloads';
import { describeStop } from '../lib/describeStop';

/**
 * The download of all the missing episodes, why it stopped and until when its source is not asked. Nothing shows while
 * the series has no source.
 * @example <DownloadControls series={series} />
 */
export function DownloadControls({ series }: { series: DubbedSeries }) {
	const { episodes, stopped } = useSiteDownloads(series.id);
	const { source, blockedReason } = useFirstSource(series);
	const { download, isAsking, stop, isStopping } = useSiteDownloadActions(series.id);
	const waiting = episodes.filter(isInProgress).length;
	if (!source && waiting === 0) return null;
	return (
		<div className='space-y-3'>
			<div className='flex flex-wrap items-center gap-3'>
				{waiting > 0 ? (
					<>
						<Button size='sm' disabled={isStopping} onClick={stop}>Parar</Button>
						<span className='text-xs text-warning'>{waiting === 1 ? '1 episódio na fila' : `${waiting} episódios na fila`}</span>
					</>
				) : (
					<Button size='sm' disabled={isAsking || blockedReason !== undefined} onClick={() => download({ allMissing: true })}>Baixar todos os faltantes</Button>
				)}
			</div>
			{blockedReason && <Alert variant='warning'>{blockedReason}</Alert>}
			{stopped && <Alert variant='warning'>{describeStop(stopped)}</Alert>}
		</div>
	);
}
