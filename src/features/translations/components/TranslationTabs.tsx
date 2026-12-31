import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { formatDateTime } from '../../../lib/formatDate';
import type { QueuedTranslation, TranslationQueue } from '../services/types';
import { NothingToTranslateList } from './NothingToTranslateList';
import { RowList } from './RowList';
import { TranslationTitle } from './TranslationTitle';

const TABS = [
	{ id: 'fila', label: 'Fila' },
	{ id: 'concluidas', label: 'Concluídas' },
	{ id: 'falhas', label: 'Falhas' },
	{ id: 'sem-legenda', label: 'Sem legenda para traduzir' }
] as const;
type TabId = (typeof TABS)[number]['id'];

const PANEL_ID = 'translations-panel';
const tabElementId = (id: TabId) => `translations-tab-${id}`;

interface RowProps {
	item: { title: string; seriesId: number | null };
	date: string;
	detail?: string | null;
	action?: ReactNode;
}

function TranslationRow({ item, date, detail, action }: RowProps) {
	return (
		<li className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2'>
			<div className='flex min-w-0 max-w-full flex-col'>
				<TranslationTitle title={item.title} seriesId={item.seriesId} />
				{detail && <span className='break-words text-xs text-danger'>{detail}</span>}
			</div>
			<div className='flex shrink-0 items-center gap-3'>
				<span className='font-mono text-xs text-text-muted'>{formatDateTime(date)}</span>
				{action}
			</div>
		</li>
	);
}

interface TranslationTabsProps {
	queue: TranslationQueue;
	busyId: number | null;
	onRetry: (id: number) => void;
	onCancel: (item: QueuedTranslation) => void;
}

function TabContent({ tab, queue, busyId, onRetry, onCancel }: TranslationTabsProps & { tab: TabId }) {
	if (tab === 'sem-legenda') return <NothingToTranslateList />;
	if (tab === 'concluidas') {
		return <RowList emptyText='Nenhuma tradução concluída'>{queue.completed.map((item) => <TranslationRow key={item.id} item={item} date={item.completedAt} />)}</RowList>;
	}
	if (tab === 'falhas') {
		return (
			<RowList emptyText='Nenhuma falha'>
				{queue.failed.map((item) => (
					<TranslationRow
						key={item.id}
						item={item}
						date={item.failedAt}
						detail={item.reason}
						action={
							<Button size='sm' disabled={busyId === item.id} aria-label={`Tentar de novo: ${item.title}`} onClick={() => onRetry(item.id)}>
								Tentar de novo
							</Button>
						}
					/>
				))}
			</RowList>
		);
	}
	return (
		<RowList emptyText='Nada na fila'>
			{queue.queued.map((item) => (
				<TranslationRow
					key={item.id}
					item={item}
					date={item.createdAt}
					action={
						<Button size='sm' variant='ghost' disabled={busyId === item.id} aria-label={`Cancelar: ${item.title}`} onClick={() => onCancel(item)}>
							Cancelar
						</Button>
					}
				/>
			))}
		</RowList>
	);
}

/**
 * Queue, completed and failed requests, and the files with nothing to translate; the selected tab lives in `?aba=`.
 * @example <TranslationTabs queue={queue} busyId={null} onRetry={retry} onCancel={setPendingCancel} />
 */
export function TranslationTabs(props: TranslationTabsProps) {
	const { completed, completedTotal } = props.queue;
	const [params, setParams] = useSearchParams();
	const current = TABS.find(({ id }) => id === params.get('aba')) ?? TABS[0];
	const isTruncated = current.id === 'concluidas' && completedTotal > completed.length;
	return (
		<section aria-label='Traduções por estado' className='rounded-lg border border-border bg-surface shadow-raised'>
			<div className='flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2'>
				<div role='tablist' aria-label='Estado' className='inline-flex flex-wrap rounded-md border border-border bg-surface p-0.5'>
					{TABS.map(({ id, label }) => (
						<button
							key={id}
							id={tabElementId(id)}
							type='button'
							role='tab'
							aria-selected={id === current.id}
							aria-controls={PANEL_ID}
							onClick={() => setParams({ aba: id }, { replace: true })}
							className={`h-7 rounded-sm px-3 text-xs font-medium transition-colors ${FOCUS_RING} ${
								id === current.id ? 'bg-surface-raised text-text shadow-raised' : 'text-text-muted hover:text-text'
							}`}
						>
							{label}
						</button>
					))}
				</div>
				{isTruncated && <span className='text-xs text-text-muted'>{`mostrando ${completed.length} de ${completedTotal}`}</span>}
			</div>
			<div role='tabpanel' id={PANEL_ID} aria-labelledby={tabElementId(current.id)}>
				<TabContent {...props} tab={current.id} />
			</div>
		</section>
	);
}
