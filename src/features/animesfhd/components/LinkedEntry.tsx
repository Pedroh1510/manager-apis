import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { useDeleteSeriesLink, useRefreshEntry } from '../hooks/useSeriesLink';
import { useSiteDownloads } from '../hooks/useSiteDownloads';
import { describeBlock } from '../lib/describeBlock';
import type { SeriesLink } from '../services/types';

/**
 * The saved entry of AnimesFHD, and until when it is not asked.
 * @example <LinkedEntry seriesId={7} link={link} />
 */
export function LinkedEntry({ seriesId, link }: { seriesId: number; link: SeriesLink }) {
	const block = useSiteDownloads(seriesId).blocked.animesfhd;
	const remove = useDeleteSeriesLink(seriesId);
	const refresh = useRefreshEntry(seriesId);
	const [isConfirming, setIsConfirming] = useState(false);
	return (
		<div className='flex flex-wrap items-center gap-3'>
			<div className='min-w-0 flex-1'>
				<p className='break-words text-sm text-text'>{link.name}</p>
				{block && <p className='text-xs text-warning'>{`Ligação sem uso agora: ${describeBlock('animesfhd', block)}`}</p>}
			</div>
			<Button size='sm' variant='ghost' disabled={refresh.isPending || block?.blocksSearch} onClick={() => refresh.mutate(link.entryId)}>{refresh.isPending ? 'Atualizando…' : 'Atualizar'}</Button>
			<Button size='sm' variant='ghost' disabled={remove.isPending} onClick={() => setIsConfirming(true)}>Remover ligação</Button>
			<ConfirmDialog
				open={isConfirming}
				title='Remover ligação'
				message={`Remover a ligação com "${link.name}"? Os downloads que vêm do AnimesFHD param; os do FenixFlix continuam e os episódios já importados ficam.`}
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
