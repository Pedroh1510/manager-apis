import { FOCUS_RING } from '../../../components/ui/focusRing';
import { Toggle } from '../../../components/ui/Toggle';
import type { SiteRows } from '../../animesfhd/hooks/useSiteDownloads';
import { targetKey, type ActionTarget } from '../hooks/useSeriesActions';
import { seasonLabel } from '../lib/formatSeries';
import type { EpisodeDownload, EpisodeSubtitles, SeasonDetail } from '../services/types';
import { DeleteAction, SearchActions } from './ActionIcons';
import { EpisodesTable, type SeriesRowActions } from './EpisodesTable';

interface SeasonSectionProps {
	seriesId: number;
	season: SeasonDetail;
	isOpen: boolean;
	onToggle: () => void;
	/** Downloads of the whole series, by episode id. */
	downloads: ReadonlyMap<number, EpisodeDownload>;
	/** Subtitles of the whole series, by episode id. */
	subtitles: ReadonlyMap<number, EpisodeSubtitles>;
	/** Episodes of the whole series whose file has no pt-BR subtitle. */
	withoutPortuguese: ReadonlySet<number>;
	/** Null when the series is not linked to AnimesFHD. */
	site: SiteRows | null;
	actions: SeriesRowActions;
}

/**
 * Collapsible season: header with counts, monitor switch, search and delete actions; episodes when open.
 * @example <SeasonSection seriesId={1} season={season} isOpen onToggle={toggle} downloads={downloads} subtitles={subtitles} withoutPortuguese={ids} site={site} actions={actions} />
 */
export function SeasonSection({ seriesId, season, isOpen, onToggle, downloads, subtitles, withoutPortuguese, site, actions }: SeasonSectionProps) {
	const title = seasonLabel(season.seasonNumber);
	const target: ActionTarget = { kind: 'season', seasonNumber: season.seasonNumber };
	const hasFiles = season.episodes.some((episode) => episode.file);
	const downloadCount = season.episodes.filter((episode) => downloads.has(episode.id)).length;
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
						<span className='flex gap-3 text-xs font-normal'>
							{downloadCount > 0 && <span className='text-warning'>{`${downloadCount} baixando`}</span>}
							<span className='font-mono text-text-muted'>{`${season.episodeFileCount}/${season.episodeCount}`}</span>
						</span>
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
			{isOpen && <EpisodesTable seriesId={seriesId} season={season} downloads={downloads} subtitles={subtitles} withoutPortuguese={withoutPortuguese} site={site} actions={actions} />}
		</section>
	);
}
