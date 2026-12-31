import { Button } from '../../../components/ui/Button';
import { useNow } from '../hooks/useNow';
import { formatElapsed, formatTranslatedLines } from '../lib/formatTranslation';
import type { RunningTranslation } from '../services/types';
import { TranslationTitle } from './TranslationTitle';

interface RowProps {
	item: RunningTranslation;
	isBusy: boolean;
	onCancel: () => void;
}

/** The bar has no percentage because Lingarr's API never says how many lines the subtitle has. */
function RunningRow({ item, isBusy, onCancel }: RowProps) {
	const elapsed = useNow() - Date.parse(item.startedAt);
	return (
		<li className='space-y-2 px-4 py-3'>
			<div className='flex items-center justify-between gap-4'>
				<TranslationTitle title={item.title} seriesId={item.seriesId} />
				<Button size='sm' variant='ghost' disabled={isBusy} aria-label={`Cancelar: ${item.title}`} onClick={onCancel}>
					Cancelar
				</Button>
			</div>
			<div role='progressbar' aria-label={`Progresso de ${item.title}`} className='h-1.5 overflow-hidden rounded-full bg-surface-raised'>
				<div className='h-full w-1/3 animate-indeterminate rounded-full bg-accent motion-reduce:w-full motion-reduce:animate-none motion-reduce:opacity-50' />
			</div>
			<p className='flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-text-muted'>
				{item.translatedLines !== null && <span>{formatTranslatedLines(item.translatedLines)}</span>}
				<span>{formatElapsed(elapsed)}</span>
			</p>
		</li>
	);
}

interface RunningTranslationsProps {
	items: RunningTranslation[];
	busyId: number | null;
	onCancel: (item: RunningTranslation) => void;
}

/**
 * What Lingarr is translating now, with a running clock.
 * @example <RunningTranslations items={queue.translating} busyId={null} onCancel={setPendingCancel} />
 */
export function RunningTranslations({ items, busyId, onCancel }: RunningTranslationsProps) {
	return (
		<section aria-label='Traduzindo agora' className='rounded-lg border border-border bg-surface shadow-raised'>
			<h2 className='border-b border-border px-4 py-3 text-sm font-semibold text-text'>Traduzindo agora</h2>
			{items.length === 0 ? (
				<p className='px-4 py-6 text-center text-sm text-text-muted'>Nenhuma tradução em andamento</p>
			) : (
				<ul className='divide-y divide-border'>
					{items.map((item) => <RunningRow key={item.id} item={item} isBusy={busyId === item.id} onCancel={() => onCancel(item)} />)}
				</ul>
			)}
		</section>
	);
}
