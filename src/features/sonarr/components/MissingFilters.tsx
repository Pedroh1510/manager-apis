import { Chip } from '../../../components/ui/ChipGroup';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import type { MissingSort } from '../services/types';
import { MISSING_SORTS } from '../lib/missingSorts';

interface MissingFiltersProps {
	onlyWithoutRelease: boolean;
	sort: MissingSort;
	onOnlyWithoutReleaseChange: (isOn: boolean) => void;
	onSortChange: (sort: MissingSort) => void;
}

/**
 * The "Sem lançamento" filter and the order of the missing list.
 * @example <MissingFilters onlyWithoutRelease={false} sort='' onOnlyWithoutReleaseChange={...} onSortChange={...} />
 */
export function MissingFilters({ onlyWithoutRelease, sort, onOnlyWithoutReleaseChange, onSortChange }: MissingFiltersProps) {
	return (
		<div className='flex flex-wrap items-center justify-between gap-2'>
			<Chip isActive={onlyWithoutRelease} onClick={() => onOnlyWithoutReleaseChange(!onlyWithoutRelease)}>
				Sem lançamento
			</Chip>
			<select
				aria-label='Ordenar por'
				value={sort}
				onChange={(event) => onSortChange(event.target.value as MissingSort)}
				className={`h-8 rounded-md border border-border bg-surface px-2 text-sm text-text ${FOCUS_RING}`}
			>
				{MISSING_SORTS.map((option) => (
					<option key={option.value} value={option.value}>
						{option.label}
					</option>
				))}
			</select>
		</div>
	);
}
