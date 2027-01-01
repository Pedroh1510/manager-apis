import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useDeleteNyaaName, useNyaaNames } from '../hooks/useNyaaNames';
import type { NyaaName } from '../services/types';

/**
 * The saved names of a series, each with a confirmed delete.
 * @example <NyaaNameList tvdbId={123} />
 */
export function NyaaNameList({ tvdbId }: { tvdbId: number }) {
	const { data: names, error, isPending } = useNyaaNames(tvdbId);
	const remove = useDeleteNyaaName(tvdbId);
	const [pendingDelete, setPendingDelete] = useState<NyaaName | null>(null);
	if (isPending) return <p className='text-sm text-text-muted'>Carregando nomes…</p>;
	if (!names) return <ErrorMessage message={getApiErrorMessage(error)} />;
	return (
		<>
			{names.length === 0 && <p className='text-sm text-text-muted'>Nenhum nome salvo para esta série</p>}
			{names.length > 0 && (
				<ul>
					{names.map((item) => (
						<li key={item.id} className='flex items-center justify-between gap-3 border-b border-border py-1.5 text-sm last:border-b-0'>
							<span className='min-w-0 break-words text-text'>{item.name}</span>
							<Button size='sm' variant='ghost' aria-label={`Apagar ${item.name}`} disabled={remove.isPending} onClick={() => setPendingDelete(item)}>
								Apagar
							</Button>
						</li>
					))}
				</ul>
			)}
			<ConfirmDialog
				open={pendingDelete !== null}
				title='Apagar nome'
				message={`Apagar "${pendingDelete?.name ?? ''}"? O Sonarr deixa de reconhecer os lançamentos com este nome.`}
				confirmLabel='Apagar'
				onCancel={() => setPendingDelete(null)}
				onConfirm={() => {
					if (pendingDelete) remove.mutate(pendingDelete.id);
					setPendingDelete(null);
				}}
			/>
		</>
	);
}
