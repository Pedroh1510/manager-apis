import { usePendencyCount } from '../hooks/usePendencies';

/** How many pendencies wait, for the menu; nothing while it is zero or unknown. */
export function PendenciesCount() {
	const count = usePendencyCount();
	if (!count) return null;
	return <span className='ml-auto rounded-sm bg-warning-bg px-1.5 font-mono text-[11px] font-medium tabular-nums text-warning'>{count}</span>;
}
