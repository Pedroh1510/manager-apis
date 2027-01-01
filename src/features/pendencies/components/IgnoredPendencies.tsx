import { FOCUS_RING } from '../../../components/ui/focusRing';
import type { Pendency } from '../services/types';
import { PendencyRow } from './PendencyRow';

interface IgnoredPendenciesProps {
	items: Pendency[];
	busyKey: string | null;
	onUndo: (key: string) => void;
}

/**
 * What was taken off the list, collapsed; absent when nothing was.
 * @example <IgnoredPendencies items={ignored} busyKey={null} onUndo={(key) => setIgnored(key, false)} />
 */
export function IgnoredPendencies({ items, busyKey, onUndo }: IgnoredPendenciesProps) {
	if (items.length === 0) return null;
	return (
		<details className='rounded-lg border border-dashed border-border'>
			<summary className={`cursor-pointer rounded-lg px-4 py-3 text-sm text-text-muted hover:text-text ${FOCUS_RING}`}>{`Ignorados (${items.length})`}</summary>
			<ul className='divide-y divide-border border-t border-border'>
				{items.map((item) => (
					<PendencyRow key={item.key} item={item} actionLabel='Desfazer' isBusy={busyKey === item.key} onAction={() => onUndo(item.key)} />
				))}
			</ul>
		</details>
	);
}
