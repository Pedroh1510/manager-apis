import { Chip, ChipGroup, type ChipOption } from '../../../components/ui/ChipGroup';
import { Input } from '../../../components/ui/Input';
import type { LookupFilters, LookupStatus } from '../lib/filterLookup';

const STATUS_CHIPS: ChipOption<LookupStatus>[] = [
	{ value: 'all', label: 'Todas' }, { value: 'upcoming', label: 'Ainda não lançou' }, { value: 'continuing', label: 'Em exibição' }, { value: 'ended', label: 'Terminada' }
];

function YearInput({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (year: string) => void }) {
	return (
		<Input aria-label={label} placeholder={placeholder} inputMode='numeric' maxLength={4} value={value}
			onChange={(event) => onChange(event.target.value.replace(/\D/g, ''))} className='!w-16 text-center' />
	);
}

interface LookupFilterBarProps {
	filters: LookupFilters;
	onChange: (change: Partial<LookupFilters>) => void;
}

/**
 * Status, animation and year filters over the lookup results.
 * @example <LookupFilterBar filters={filters} onChange={setFilters} />
 */
export function LookupFilterBar({ filters, onChange }: LookupFilterBarProps) {
	const { yearFrom, yearTo, status, onlyAnimation } = filters;
	return (
		<div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
			<ChipGroup name='Status' chips={STATUS_CHIPS} value={status} onChange={(value) => onChange({ status: value })} />
			<Chip isActive={onlyAnimation} onClick={() => onChange({ onlyAnimation: !onlyAnimation })}>Animação/anime</Chip>
			<div role='group' aria-label='Ano' className='flex items-center gap-2 text-xs text-text-muted'>
				Ano
				<YearInput label='Ano de' placeholder='de' value={yearFrom} onChange={(value) => onChange({ yearFrom: value })} />
				–
				<YearInput label='Ano até' placeholder='até' value={yearTo} onChange={(value) => onChange({ yearTo: value })} />
			</div>
		</div>
	);
}
