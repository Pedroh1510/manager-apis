import type { TranslationQueue } from '../services/types';

/**
 * The four totals; a failure is the only thing drawn in red, as in the queue cards.
 * @example <TranslationCounters queue={queue} />
 */
export function TranslationCounters({ queue }: { queue: TranslationQueue }) {
	const hasFailures = queue.failed.length > 0;
	const counters = [
		{ label: 'Na fila', value: queue.queued.length },
		{ label: 'Traduzindo', value: queue.translating.length },
		{ label: 'Concluídas (7 dias)', value: queue.completedLastWeek },
		{ label: 'Falhas', value: queue.failed.length, isAlert: hasFailures }
	];
	return (
		<section aria-label='Resumo'>
			<dl className='grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4'>
				{counters.map(({ label, value, isAlert = false }) => (
					<div key={label} className={`rounded-lg border bg-surface px-4 py-3 shadow-raised ${isAlert ? 'border-danger/60' : 'border-border'}`}>
						<dt className='text-[11px] font-medium uppercase tracking-wider text-text-subtle'>{label}</dt>
						<dd className={`font-mono text-2xl tabular-nums ${isAlert ? 'font-semibold text-danger' : 'text-text'}`}>{value}</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
