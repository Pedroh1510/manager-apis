import { FOCUS_RING } from '../../../components/ui/focusRing';
import { Toggle } from '../../../components/ui/Toggle';
import { targetKey, type ActionTarget } from '../hooks/useSeriesActions';
import { seasonLabel } from '../lib/formatSeries';
import type { SeasonDetail } from '../services/types';
import { DeleteAction, SearchActions } from './ActionIcons';
import { EpisodesTable, type SeriesRowActions } from './EpisodesTable';

interface SeasonSectionProps {
	season: SeasonDetail;
	isOpen: boolean;
	onToggle: () => void;
	actions: SeriesRowActions;
}

/**
 * Collapsible season: header with count, monitor switch, search and delete actions; episodes when open.
 * @example <SeasonSection season={season} isOpen onToggle={toggle} actions={actions} />
 */
export function SeasonSection({ season, isOpen, onToggle, actions }: SeasonSectionProps) {
	const title = seasonLabel(season.seasonNumber);
	const target: ActionTarget = { kind: 'season', seasonNumber: season.seasonNumber };
	const hasFiles = season.episodes.some((episode) => episode.file);
	return (
		<section className='space-y-2'>
			<div className='flex items-center gap-3'>
				<h2 className='flex-1'>
					<button
						type='button'
						aria-expanded={isOpen}
						onClick={onToggle}
						className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-sm font-semibold text-text hover:bg-surface-raised ${FOCUS_RING}`}
					>
						<span>{title}</span>
						<span className='font-mono text-xs font-normal text-text-muted'>{`${season.episodeFileCount}/${season.episodeCount}`}</span>
					</button>
				</h2>
				<Toggle
					label={`Monitorar ${title}`}
					checked={season.monitored}
					disabled={actions.busyMonitorKey === targetKey(target)}
					onChange={(monitored) => actions.toggleMonitored(target, monitored)}
				/>
				<span className='inline-flex gap-1'>
					<SearchActions
						subject={title}
						isSearching={actions.busySearchKey === targetKey(target)}
						onSearch={() => actions.search(target)}
						onInteractive={() => actions.openReleases(target, title)}
					/>
					{hasFiles ? (
						<DeleteAction subject={title} isDisabled={actions.isDeleting} onDelete={() => actions.requestDelete(target)} />
					) : (
						// Keeps the switches of all season headers in one column.
						<span className='w-7' aria-hidden='true' />
					)}
				</span>
			</div>
			{isOpen && <EpisodesTable season={season} actions={actions} />}
		</section>
	);
}
