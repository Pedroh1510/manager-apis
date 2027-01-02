import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { Input } from '../../../components/ui/Input';
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Pagination } from '../../../components/ui/Pagination';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useDebouncedValue } from '../../../lib/useDebouncedValue';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { MissingFilters } from '../components/MissingFilters';
import { MissingTable } from '../components/MissingTable';
import { ReleasesDrawer } from '../components/ReleasesDrawer';
import { useMissingActions } from '../hooks/useMissingActions';
import { useMissingParams } from '../hooks/useMissingParams';
import { missingSubject } from '../lib/formatSeries';
import { fetchMissing } from '../services/api';
import type { MissingFilters as Filters, MissingPage, ReleaseSearch } from '../services/types';

const NAME_DEBOUNCE_MS = 300;

function emptyMessage({ name, onlyWithoutRelease }: Filters): string {
	const subject = onlyWithoutRelease ? 'Nenhum episódio sem lançamento' : 'Nenhum episódio faltando';
	return name ? `${subject} em série com esse nome` : subject;
}

interface MissingContentProps {
	data: MissingPage;
	filters: Filters;
	onPageChange: (page: number) => void;
}

/** Keyed by page and filters, so its selection starts empty on every list (AC 23). */
function MissingContent({ data, filters, onPageChange }: MissingContentProps) {
	const actions = useMissingActions();
	const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
	const [isConfirmingAll, setIsConfirmingAll] = useState(false);
	const [releaseSearch, setReleaseSearch] = useState<ReleaseSearch | null>(null);
	const isLingarrOn = useServerConfig().data?.lingarr === true;
	const { filteredEpisodeIds } = data;
	if (data.totalRecords === 0) {
		return <p className='py-8 text-center text-sm text-text-muted'>{emptyMessage(filters)}</p>;
	}
	return (
		<>
			<div className='flex flex-wrap items-center justify-between gap-2'>
				<div className='flex gap-2'>
					<Button disabled={selected.size === 0 || actions.isSearchingSelected} onClick={() => actions.searchSelected([...selected], () => setSelected(new Set()))}>
						{`Buscar selecionados (${selected.size})`}
					</Button>
					<Button onClick={() => setIsConfirmingAll(true)}>{filteredEpisodeIds ? `Buscar todos (${filteredEpisodeIds.length})` : 'Buscar todos'}</Button>
				</div>
				<Pagination page={data.page} totalPages={Math.max(1, Math.ceil(data.totalRecords / data.pageSize))} onChange={onPageChange} />
			</div>
			<MissingTable
				records={data.records}
				selected={selected}
				onSelectionChange={setSelected}
				busyEpisodeId={actions.busyEpisodeId}
				onSearch={(episode) => actions.searchOne(episode.episodeId)}
				onInteractive={(episode) => setReleaseSearch({ query: { episodeId: episode.episodeId }, subject: missingSubject(episode) })}
				onEnglish={
					isLingarrOn
						? (episode) => {
								const { seriesId, episodeId } = episode;
								setReleaseSearch({ query: { episodeId }, subject: missingSubject(episode), translate: { seriesId, episodeId } });
							}
						: null
				}
			/>
			<ConfirmDialog
				open={isConfirmingAll}
				title='Buscar todos'
				message={`Buscar ${data.totalRecords} episódios faltantes?`}
				onCancel={() => setIsConfirmingAll(false)}
				onConfirm={() => {
					setIsConfirmingAll(false);
					if (filteredEpisodeIds) actions.searchFiltered(filteredEpisodeIds);
					else actions.searchAll();
				}}
			/>
			<ReleasesDrawer search={releaseSearch} onClose={() => setReleaseSearch(null)} />
		</>
	);
}

/**
 * Sonarr's wanted/missing, 20 per page, newest first, filtered by series name or by "Sem lançamento" and sorted by
 * the last search; search one, the selected or all of the list (decisions F1, F2).
 * @example <Route path='sonarr/faltantes' element={<MissingEpisodesPage />} />
 */
export function MissingEpisodesPage() {
	const { page, name, onlyWithoutRelease, sort, setPage, setName, setOnlyWithoutRelease, setSort } = useMissingParams();
	const wantedName = name.trim();
	const settledName = useDebouncedValue(wantedName, NAME_DEBOUNCE_MS);
	const filters: Filters = { name: wantedName, onlyWithoutRelease, sort };
	// While the name settles, the old list is hidden: its "search all" would not match the field.
	const isSettling = settledName !== wantedName;
	const missing = useQuery({ queryKey: ['sonarr', 'missing', page, filters], queryFn: () => fetchMissing(page, filters), enabled: !isSettling });
	const data = isSettling ? undefined : missing.data;
	return (
		<div className='mx-auto max-w-6xl space-y-4'>
			<PageHeader
				title='Faltantes'
				subtitle={data ? `${data.totalRecords} episódios ${onlyWithoutRelease ? 'sem lançamento' : 'monitorados sem arquivo'}` : undefined}
				actions={<Input type='search' aria-label='Filtrar pelo nome da série' placeholder='Filtrar pelo nome da série' value={name} onChange={(event) => setName(event.target.value)} className='w-64' />}
			/>
			<MissingFilters onlyWithoutRelease={onlyWithoutRelease} sort={sort} onOnlyWithoutReleaseChange={setOnlyWithoutRelease} onSortChange={setSort} />
			{(isSettling || missing.isPending) && <LoadingSpinner />}
			{!isSettling && missing.isError && <ErrorMessage message={getApiErrorMessage(missing.error)} />}
			{data && <MissingContent key={`${page}:${JSON.stringify(filters)}`} data={data} filters={filters} onPageChange={setPage} />}
		</div>
	);
}
