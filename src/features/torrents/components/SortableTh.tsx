import { FOCUS_RING } from '../../../components/ui/focusRing';
import { Th } from '../../../components/ui/Table';
import type { SortDirection } from '../lib/arrangeTorrents';

interface SortableThProps {
	label: string;
	/** Current direction when the table is sorted by this column. */
	direction?: SortDirection;
	onSort: () => void;
}

const ARIA_SORT = { asc: 'ascending', desc: 'descending' } as const;

/**
 * Column header that sorts the table on click; the arrow points up when ascending.
 * @example <SortableTh label='ETA' direction='asc' onSort={() => sortBy(column)} />
 */
export function SortableTh({ label, direction, onSort }: SortableThProps) {
	return (
		<Th aria-sort={direction && ARIA_SORT[direction]}>
			<button
				type='button'
				onClick={onSort}
				className={`group inline-flex items-center gap-1 rounded-sm uppercase tracking-wider transition-colors hover:text-text ${FOCUS_RING} ${direction ? 'text-text' : ''}`}
			>
				{label}
				<svg
					aria-hidden='true'
					viewBox='0 0 8 8'
					className={`h-2 w-2 fill-current ${direction ? '' : 'opacity-0 group-hover:opacity-40'} ${direction === 'desc' ? 'rotate-180' : ''}`}
				>
					<path d='M4 1.5 7.5 6.5h-7z' />
				</svg>
			</button>
		</Th>
	);
}
