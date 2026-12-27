import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from '../../../components/ui/Button';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { getApiErrorMessage } from '../../../lib/apiError';
import { WEEKDAY_LONG, formatMonthTitle } from '../lib/formatSeasonCard';
import type { SeasonSort, SeasonTab } from '../lib/seasonParams';
import { groupByMonth, groupByWeekday, sortSeasonItems } from '../lib/sortSeasonItems';
import type { AnimeSeasonItem, AnimeSeasonList } from '../services/types';
import { AnimeSeasonCard } from './AnimeSeasonCard';

interface SeasonResultsProps {
	list: UseQueryResult<AnimeSeasonList>;
	/** After the tab split, the adult filter and the search. */
	visibleItems: AnimeSeasonItem[];
	sort: SeasonSort;
	tab: SeasonTab;
	isSonarrOn: boolean;
}

const SKELETON_COUNT = 12;
const GRID_CLS = 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6';
const emptyCls = 'py-12 text-center text-sm text-text-muted';

function SkeletonGrid() {
	return (
		<div className={GRID_CLS} aria-busy='true'>
			{Array.from({ length: SKELETON_COUNT }, (_, index) => (
				<div key={index} data-testid='season-card-skeleton' className='animate-pulse overflow-hidden rounded-lg border border-border bg-surface'>
					<div className='aspect-[2/3] bg-surface-raised' />
					<div className='space-y-2 p-2.5'><div className='h-3 w-3/4 rounded bg-surface-raised' /><div className='h-3 w-1/2 rounded bg-surface-raised' /></div>
				</div>
			))}
		</div>
	);
}

function CardGrid({ items, isUpcoming, isSonarrOn }: { items: AnimeSeasonItem[]; isUpcoming: boolean; isSonarrOn: boolean }) {
	return (
		<div data-testid='season-grid' className={GRID_CLS}>
			{items.map((item) => <AnimeSeasonCard key={item.id} item={item} isUpcoming={isUpcoming} isSonarrOn={isSonarrOn} />)}
		</div>
	);
}

interface Block {
	title: string;
	items: AnimeSeasonItem[];
}

const weekdayBlocks = (items: AnimeSeasonItem[]): Block[] =>
	groupByWeekday(items).map(({ day, items: dayItems }) => ({ title: day ? WEEKDAY_LONG[day] : 'Sem dia definido', items: dayItems }));

const monthBlocks = (items: AnimeSeasonItem[]): Block[] =>
	groupByMonth(items).map(({ year, month, items: monthItems }) => ({ title: formatMonthTitle(year, month), items: monthItems }));

function CardBlocks({ blocks, isUpcoming, isSonarrOn }: { blocks: Block[]; isUpcoming: boolean; isSonarrOn: boolean }) {
	return (
		<div className='space-y-6'>
			{blocks.map(({ title, items }) => (
				<section key={title} aria-label={title}>
					<h2 className='mb-2 text-xs font-semibold uppercase tracking-wider text-text-subtle'>{title}</h2>
					<CardGrid items={items} isUpcoming={isUpcoming} isSonarrOn={isSonarrOn} />
				</section>
			))}
		</div>
	);
}

function VisibleCards({ visibleItems, sort, tab, isSonarrOn }: Omit<SeasonResultsProps, 'list'>) {
	if (visibleItems.length === 0) return <p className={emptyCls}>Nenhum anime encontrado</p>;
	if (tab === 'upcoming') return <CardBlocks blocks={monthBlocks(visibleItems)} isUpcoming isSonarrOn={isSonarrOn} />;
	if (tab === 'season' && sort === 'weekday') return <CardBlocks blocks={weekdayBlocks(visibleItems)} isUpcoming={false} isSonarrOn={isSonarrOn} />;
	return <CardGrid items={sortSeasonItems(visibleItems, sort)} isUpcoming={tab === 'undated'} isSonarrOn={isSonarrOn} />;
}

/**
 * Loading, error, empty, truncated notice and the grid (plain, by weekday or by month) of the season screen.
 * @example <SeasonResults list={list} visibleItems={items} sort='popularity' tab='season' isSonarrOn />
 */
export function SeasonResults({ list, ...cards }: SeasonResultsProps) {
	if (list.isPending) return <SkeletonGrid />;
	if (list.isError) {
		return (
			<div className='space-y-3'>
				<ErrorMessage message={getApiErrorMessage(list.error)} />
				<Button onClick={() => void list.refetch()}>Tentar de novo</Button>
			</div>
		);
	}
	if (list.data.items.length === 0) return <p className={emptyCls}>Nenhum anime nesta temporada</p>;
	return (
		<div className='space-y-3'>
			{list.data.truncated && <p className='text-xs text-text-muted'>Lista limitada aos {list.data.items.length} animes mais populares ainda não lançados</p>}
			<VisibleCards {...cards} />
		</div>
	);
}
