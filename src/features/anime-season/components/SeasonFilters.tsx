import { FOCUS_RING } from '../../../components/ui/focusRing';
import { Input } from '../../../components/ui/Input';
import { Toggle } from '../../../components/ui/Toggle';
import type { SeasonSort, SonarrFilter } from '../lib/seasonParams';
import type { AnimeType } from '../services/types';

interface SeasonFiltersProps {
	type: AnimeType;
	onType: (type: AnimeType) => void;
	/** null hides the sort picker (upcoming sorts by popularity only). */
	sort: SeasonSort | null;
	onSort: (sort: SeasonSort) => void;
	/** null hides the filter (Sonarr off or not answering). */
	sonarr: SonarrFilter | null;
	onSonarr: (sonarr: SonarrFilter) => void;
	search: string;
	onSearch: (search: string) => void;
	isAdultShown: boolean;
	onAdultShown: (isShown: boolean) => void;
}

interface Chip<T> {
	value: T;
	label: string;
}

const TYPE_CHIPS: Chip<AnimeType>[] = [
	{ value: 'tv', label: 'TV' }, { value: 'ona', label: 'ONA' }, { value: 'movie', label: 'Filme' }, { value: 'ova', label: 'OVA' }, { value: 'special', label: 'Especial' }
];

const SONARR_CHIPS: Chip<SonarrFilter>[] = [
	{ value: 'all', label: 'Todos' }, { value: 'outside', label: 'Fora do Sonarr' }, { value: 'inSonarr', label: 'No Sonarr' }
];

const SORT_LABELS: Record<SeasonSort, string> = { popularity: 'Popularidade', score: 'Score', weekday: 'Dia de exibição' };

const chipCls = (isActive: boolean) =>
	`h-7 rounded-full border px-3 text-xs font-medium transition-colors ${FOCUS_RING} ${isActive ? 'border-accent bg-accent text-white' : 'border-border bg-surface text-text-muted hover:text-text'}`;

interface ChipGroupProps<T> {
	name: string;
	chips: Chip<T>[];
	value: T;
	onChange: (value: T) => void;
}

function ChipGroup<T extends string>({ name, chips, value, onChange }: ChipGroupProps<T>) {
	return (
		<div role='group' aria-label={name} className='flex flex-wrap gap-1.5'>
			{chips.map((chip) => (
				<button key={chip.value} type='button' aria-pressed={chip.value === value} className={chipCls(chip.value === value)} onClick={() => onChange(chip.value)}>
					{chip.label}
				</button>
			))}
		</div>
	);
}

/**
 * Type and Sonarr chips, sort, title search and the adult toggle of the season screen.
 * @example <SeasonFilters type='tv' onType={setType} sort='popularity' ... />
 */
export function SeasonFilters({ type, onType, sort, onSort, sonarr, onSonarr, search, onSearch, isAdultShown, onAdultShown }: SeasonFiltersProps) {
	return (
		<div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
			<ChipGroup name='Tipo' chips={TYPE_CHIPS} value={type} onChange={onType} />
			{sonarr && <ChipGroup name='Situação no Sonarr' chips={SONARR_CHIPS} value={sonarr} onChange={onSonarr} />}
			{sort && (
				<select aria-label='Ordenar por' value={sort} onChange={(event) => onSort(event.target.value as SeasonSort)}
					className={`h-8 rounded-md border border-border bg-surface px-2 text-sm text-text ${FOCUS_RING}`}>
					{(Object.keys(SORT_LABELS) as SeasonSort[]).map((value) => <option key={value} value={value}>{SORT_LABELS[value]}</option>)}
				</select>
			)}
			<Input type='search' aria-label='Buscar anime' placeholder='Buscar por título' value={search} onChange={(event) => onSearch(event.target.value)} className='w-56' />
			<Toggle checked={isAdultShown} onChange={onAdultShown} label='Mostrar conteúdo adulto' showLabel />
		</div>
	);
}
