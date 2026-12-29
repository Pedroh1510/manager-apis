import { useState } from 'react';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import type { DeletionSummary } from '../lib/deletion';
import { formatBytes } from '../lib/formatSeries';

interface DeleteDialogProps {
	summary: DeletionSummary;
	/** A series leaves Sonarr for good, so it has no "Baixar de novo". */
	isSeries: boolean;
	onConfirm: (keepMonitored: boolean) => void;
	onCancel: () => void;
}

function filesLine({ episodeCount, size }: DeletionSummary): string {
	if (episodeCount === 0) return 'Nenhum episódio com arquivo.';
	const episodes = episodeCount === 1 ? '1 episódio' : `${episodeCount} episódios`;
	return `${episodes} com arquivo, ${formatBytes(size)}. Os arquivos ficam na Lixeira por 7 dias.`;
}

/**
 * Confirms "Apagar do disco"; mount it per target so "Baixar de novo" always starts unchecked.
 * @example <DeleteDialog summary={summary} isSeries={false} onConfirm={remove} onCancel={close} />
 */
export function DeleteDialog({ summary, isSeries, onConfirm, onCancel }: DeleteDialogProps) {
	const [shouldRedownload, setShouldRedownload] = useState(false);
	return (
		<ConfirmDialog
			open
			title='Apagar do disco'
			message={`Apagar ${summary.name}?`}
			confirmLabel='Apagar'
			onConfirm={() => onConfirm(shouldRedownload)}
			onCancel={onCancel}
		>
			<div className='space-y-3 text-sm text-text'>
				<p>{filesLine(summary)}</p>
				{isSeries ? (
					<p>A série sai do Sonarr e a lista de importação não a adiciona de novo.</p>
				) : (
					<label className='flex items-center gap-2'>
						<input
							type='checkbox'
							checked={shouldRedownload}
							onChange={(event) => setShouldRedownload(event.target.checked)}
							className={`h-4 w-4 rounded border-border accent-accent ${FOCUS_RING}`}
						/>
						Baixar de novo
					</label>
				)}
			</div>
		</ConfirmDialog>
	);
}
