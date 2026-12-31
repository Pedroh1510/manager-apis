import { ChipGroup, type ChipOption } from '../../../components/ui/ChipGroup';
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

const TYPE_CHIPS: ChipOption<AnimeType>[] = [
	{ value: 'tv', label: 'TV' }, { value: 'ona', label: 'ONA' }, { value: 'movie', label: 'Filme' }, { value: 'ova', label: 'OVA' }, { value: 'special', label: 'Especial' }
];

const SONARR_CHIPS: ChipOption<SonarrFilter>[] = [
	{ value: 'all', label: 'Todos' }, { value: 'outside', label: 'Fora do Sonarr' }, { value: 'inSonarr', label: 'No Sonarr' }
];

const SORT_LABELS: Record<SeasonSort, string> = { popularity: 'Popularidade', score: 'Score', weekday: 'Dia de exibição' };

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
