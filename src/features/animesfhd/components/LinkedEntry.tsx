import { useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { useDeleteSeriesLink, useRefreshEntry } from '../hooks/useSeriesLink';
import { isInProgress, useSiteDownloadActions, useSiteDownloads } from '../hooks/useSiteDownloads';
import { describeBlock } from '../lib/describeBlock';
import type { SeriesLink, SiteDownloads } from '../services/types';

function describeStop({ reason, remaining }: NonNullable<SiteDownloads['stopped']>): string {
	if (remaining === 0) return `${reason}.`;
	return `${reason}. A fila parou: ${remaining === 1 ? '1 episódio não foi pedido' : `${remaining} episódios não foram pedidos`}.`;
}

/**
 * The saved entry, the download of all the missing episodes, why it stopped and until when the site is not asked.
 * @example <LinkedEntry seriesId={7} link={link} />
 */
export function LinkedEntry({ seriesId, link }: { seriesId: number; link: SeriesLink }) {
	const { episodes, stopped, blocked } = useSiteDownloads(seriesId);
	const { download, isAsking, stop, isStopping } = useSiteDownloadActions(seriesId);
	const remove = useDeleteSeriesLink(seriesId);
	const refresh = useRefreshEntry(seriesId);
	const [isConfirming, setIsConfirming] = useState(false);
	const waiting = episodes.filter(isInProgress).length;
	return (
		<div className='space-y-3'>
			<div className='flex flex-wrap items-center gap-3'>
				<p className='min-w-0 flex-1 break-words text-sm text-text'>{link.name}</p>
				{waiting > 0 && <span className='text-xs text-warning'>{waiting === 1 ? '1 episódio na fila' : `${waiting} episódios na fila`}</span>}
				{waiting > 0 ? (
					<Button size='sm' disabled={isStopping} onClick={stop}>Parar</Button>
				) : (
					<Button size='sm' disabled={isAsking || blocked !== null} onClick={() => download({ allMissing: true })}>Baixar todos os faltantes</Button>
				)}
				<Button size='sm' variant='ghost' disabled={refresh.isPending || blocked?.blocksSearch} onClick={() => refresh.mutate(link.entryId)}>{refresh.isPending ? 'Atualizando…' : 'Atualizar'}</Button>
				<Button size='sm' variant='ghost' disabled={remove.isPending} onClick={() => setIsConfirming(true)}>Remover ligação</Button>
			</div>
			{blocked && <Alert variant='warning'>{describeBlock(blocked)}</Alert>}
			{stopped && <Alert variant='warning'>{describeStop(stopped)}</Alert>}
			<ConfirmDialog
				open={isConfirming}
				title='Remover ligação'
				message={`Remover a ligação com "${link.name}"? Os downloads na fila param; os episódios já importados ficam.`}
				confirmLabel='Remover'
				onCancel={() => setIsConfirming(false)}
				onConfirm={() => {
					remove.mutate();
					setIsConfirming(false);
				}}
			/>
		</div>
	);
}
