import { Badge } from '../../../components/ui/Badge';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner';
import { getApiErrorMessage } from '../../../lib/apiError';
import { formatDateTime } from '../../../lib/formatDate';
import { useNothingToTranslate } from '../hooks/useTranslations';
import type { NothingToTranslate } from '../services/types';
import { RowList } from './RowList';
import { TranslationTitle } from './TranslationTitle';

const ACTION_BADGES = {
	replaced: <Badge variant='success'>Trocado</Badge>,
	kept: <Badge variant='neutral'>Mantido</Badge>,
	half_done: <Badge variant='danger'>Incompleto</Badge>
};

function NothingToTranslateRow({ item }: { item: NothingToTranslate }) {
	return (
		<li className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2'>
			<div className='flex min-w-0 max-w-full flex-col'>
				<TranslationTitle title={item.title} seriesId={item.seriesId} />
				<span className='break-all font-mono text-xs text-text-muted'>{item.release}</span>
				<span className={`break-words text-xs ${item.action === 'half_done' ? 'text-danger' : 'text-text-muted'}`}>{item.reason}</span>
			</div>
			<div className='flex shrink-0 items-center gap-3'>
				<span className='font-mono text-xs text-text-muted'>{formatDateTime(item.checkedAt)}</span>
				{ACTION_BADGES[item.action]}
			</div>
		</li>
	);
}

/**
 * Imported files without an English subtitle, and whether the server replaced or kept each one.
 * @example <NothingToTranslateList />
 */
export function NothingToTranslateList() {
	const { data, error } = useNothingToTranslate();
	if (data) return <RowList emptyText='Nenhum episódio sem legenda para traduzir'>{data.map((item) => <NothingToTranslateRow key={item.id} item={item} />)}</RowList>;
	return <div className='p-4'>{error ? <ErrorMessage message={getApiErrorMessage(error)} /> : <LoadingSpinner />}</div>;
}
