import { Badge } from '../../../components/ui/Badge';
import { Table, Td, Th } from '../../../components/ui/Table';
import { Toggle } from '../../../components/ui/Toggle';
import { formatDate } from '../../../lib/formatDate';
import { targetKey, type ActionTarget } from '../hooks/useSeriesActions';
import { downloadLabel, episodeStateLabel, formatEpisodeCode } from '../lib/formatSeries';
import type { EpisodeDownload, EpisodeState, SeasonDetail } from '../services/types';
import { DeleteAction, SearchActions } from './ActionIcons';

const STATE_TONE: Record<EpisodeState, string> = {
	downloaded: 'text-success',
	missing: 'text-danger',
	unaired: 'text-text-muted',
	tba: 'text-text-subtle'
};

const ALREADY_DOWNLOADING = 'já está baixando';

/** What a season or episode row can do; implemented by the detail page. */
export interface SeriesRowActions {
	toggleMonitored: (target: ActionTarget, monitored: boolean) => void;
	search: (target: ActionTarget) => void;
	openReleases: (target: ActionTarget, subject: string) => void;
	/** Opens the "Apagar do disco" confirmation. */
	requestDelete: (target: ActionTarget) => void;
	isDeleting: boolean;
	busyMonitorKey: string | null;
	busySearchKey: string | null;
}

interface EpisodesTableProps {
	season: SeasonDetail;
	/** By episode id; an episode here shows its download instead of its state. */
	downloads: ReadonlyMap<number, EpisodeDownload>;
	actions: SeriesRowActions;
}

/**
 * Episodes of one season with their state or download, a monitor switch, the two search actions and delete when there is a file.
 * @example <EpisodesTable season={season} downloads={downloads} actions={actions} />
 */
export function EpisodesTable({ season, downloads, actions }: EpisodesTableProps) {
	return (
		<Table>
			<thead>
				<tr>
					<Th>Episódio</Th>
					<Th>Título</Th>
					<Th>Exibição</Th>
					<Th>Situação</Th>
					<Th>Monitorado</Th>
					<Th className='w-28'>Ações</Th>
				</tr>
			</thead>
			<tbody>
				{season.episodes.map((episode) => {
					const code = formatEpisodeCode(season.seasonNumber, episode.episodeNumber);
					const download = downloads.get(episode.id);
					const target: ActionTarget = { kind: 'episode', episodeId: episode.id };
					return (
						<tr key={episode.id}>
							<Td className='font-mono'>{code}</Td>
							<Td>{episode.title}</Td>
							<Td className='font-mono'>{episode.airDateUtc ? formatDate(episode.airDateUtc) : '—'}</Td>
							<Td className={STATE_TONE[episode.state]}>
								{download ? (
									<Badge variant={download.state === 'queued' ? 'neutral' : 'warning'}>{downloadLabel(download)}</Badge>
								) : (
									episodeStateLabel(episode.state)
								)}
							</Td>
							<Td>
								<Toggle
									label={`Monitorar ${code}`}
									checked={episode.monitored}
									disabled={actions.busyMonitorKey === targetKey(target)}
									onChange={(monitored) => actions.toggleMonitored(target, monitored)}
								/>
							</Td>
							<Td>
								<span className='inline-flex gap-1'>
									<SearchActions
										subject={code}
										isSearching={actions.busySearchKey === targetKey(target)}
										onSearch={() => actions.search(target)}
										onInteractive={() => actions.openReleases(target, code)}
										blockedReason={download && ALREADY_DOWNLOADING}
									/>
									{episode.file && <DeleteAction subject={code} isDisabled={actions.isDeleting} onDelete={() => actions.requestDelete(target)} />}
								</span>
							</Td>
						</tr>
					);
				})}
			</tbody>
		</Table>
	);
}
