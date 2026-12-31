import { useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { PageHeader } from '../../../components/ui/PageHeader';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { SeasonFilters } from '../components/SeasonFilters';
import { SeasonNavigation } from '../components/SeasonNavigation';
import { SeasonResults } from '../components/SeasonResults';
import { useAnimeSeason } from '../hooks/useAnimeSeason';
import { useSeasonParams } from '../hooks/useSeasonParams';
import { useSonarrSituations } from '../hooks/useSonarrSituations';
import { filterBySituation } from '../lib/filterBySituation';
import { filterSeasonItems } from '../lib/filterSeasonItems';
import type { SeasonParams, SeasonTab, SonarrFilter } from '../lib/seasonParams';
import { seasonTitle } from '../lib/seasons';
import { hasPremiereMonth } from '../lib/sortSeasonItems';
import type { AnimeSeasonItem, SituationsById } from '../services/types';

const TABS: { tab: SeasonTab; label: string }[] = [
	{ tab: 'season', label: 'Temporada' }, { tab: 'upcoming', label: 'Anunciados' }, { tab: 'undated', label: 'Sem data' }
];

function pageTitle(params: SeasonParams): string {
	if (params.tab === 'season') return seasonTitle(params);
	return params.tab === 'upcoming' ? 'Anunciados' : 'Anunciados sem data';
}

/** "Anunciados" and "Sem data" come in one list; the premiere month tells them apart. */
function isInTab(item: AnimeSeasonItem, tab: SeasonTab): boolean {
	return tab === 'season' || hasPremiereMonth(item) === (tab === 'upcoming');
}

function TabSwitch({ tab, onTab }: { tab: SeasonTab; onTab: (tab: SeasonTab) => void }) {
	return (
		<div role='group' aria-label='Lista' className='inline-flex rounded-md border border-border bg-surface p-0.5'>
			{TABS.map((option) => (
				<button key={option.tab} type='button' aria-pressed={option.tab === tab} onClick={() => onTab(option.tab)}
					className={`h-7 rounded px-3 text-xs font-medium transition-colors ${FOCUS_RING} ${option.tab === tab ? 'bg-surface-raised text-text' : 'text-text-muted hover:text-text'}`}>
					{option.label}
				</button>
			))}
		</div>
	);
}

interface SonarrView {
	/** null while Sonarr is off or has not answered yet. */
	situations: SituationsById | null;
	/** null when there is nothing to filter by. */
	filter: SonarrFilter | null;
	isFilterPending: boolean;
	error: unknown;
}

/** Sonarr failing must not take the season list down: the cards go back to "Adicionar no Sonarr". */
function useSonarrView(params: SeasonParams): SonarrView {
	const config = useServerConfig();
	const isOn = config.data?.sonarr === true;
	const { data, isPending, error } = useSonarrSituations(params, isOn);
	const isUnavailable = isOn && error !== null && !data;
	const isWaiting = config.isPending || (isOn && isPending);
	return {
		situations: isOn && !isPending ? data ?? {} : null,
		filter: isOn && !isUnavailable ? params.sonarr : null,
		isFilterPending: params.sonarr !== 'all' && isWaiting,
		error: isUnavailable ? error : null
	};
}

/**
 * Anime by season from AniList: navigate seasons or the upcoming lists (dated and undated), filter, sort, search, and jump to Sonarr.
 * @example <Route path='anime/temporadas' element={<AnimeSeasonPage />} />
 */
export function AnimeSeasonPage() {
	const { params, updateParams } = useSeasonParams();
	const [search, setSearch] = useState('');
	// Starts off on every visit and is never persisted (decision Q12).
	const [isAdultShown, setAdultShown] = useState(false);
	const list = useAnimeSeason(params);
	const sonarr = useSonarrView(params);
	const isUpcoming = params.tab !== 'season';
	const sort = isUpcoming ? 'popularity' : params.sort;
	const allowed = (list.data?.items ?? []).filter((item) => isInTab(item, params.tab) && (isAdultShown || !item.isAdult));
	const inFilter = filterBySituation(allowed, sonarr.situations ?? {}, sonarr.filter ?? 'all');
	return (
		<div className='mx-auto max-w-screen-2xl space-y-4'>
			<PageHeader title={pageTitle(params)} actions={<TabSwitch tab={params.tab} onTab={(tab) => updateParams({ tab })} />} />
			{!isUpcoming && <SeasonNavigation value={params} onGo={({ year, season }) => updateParams({ year, season })} />}
			<SeasonFilters type={params.type} onType={(type) => updateParams({ type })} sort={isUpcoming ? null : params.sort} onSort={(value) => updateParams({ sort: value })}
				sonarr={sonarr.filter} onSonarr={(value) => updateParams({ sonarr: value })}
				search={search} onSearch={setSearch} isAdultShown={isAdultShown} onAdultShown={setAdultShown} />
			{sonarr.error !== null && <Alert variant='warning'>Situação no Sonarr indisponível: {getApiErrorMessage(sonarr.error)}</Alert>}
			<SeasonResults list={list} visibleItems={filterSeasonItems(inFilter, search)} sort={sort} tab={params.tab}
				situations={sonarr.situations} isFilterPending={sonarr.isFilterPending} />
		</div>
	);
}
