import { Badge } from '../../../components/ui/Badge';
import { Table, Td, Th } from '../../../components/ui/Table';
import { Toggle } from '../../../components/ui/Toggle';
import { formatDate } from '../../../lib/formatDate';
import { SiteDownloadLine } from '../../animesfhd/components/SiteDownloadLine';
import { isInProgress, type SiteRows } from '../../animesfhd/hooks/useSiteDownloads';
import { targetKey, type ActionTarget } from '../hooks/useSeriesActions';
import { downloadLabel, episodeStateLabel, formatEpisodeCode } from '../lib/formatSeries';
import type { EpisodeDownload, EpisodeState, EpisodeSubtitles, SeasonDetail } from '../services/types';
import { DeleteAction, SearchActions, SiteDownloadAction, TranslatedDownloadAction } from './ActionIcons';
import { SubtitlesLine } from './SubtitlesLine';

const STATE_TONE: Record<EpisodeState, string> = {
	downloaded: 'text-success',
	missing: 'text-danger',
	unaired: 'text-text-muted',
	tba: 'text-text-subtle'
};

const ALREADY_DOWNLOADING = 'já está baixando';
/** IMDb numbers the specials in another way, so the dubbed source could give the wrong video. */
const SPECIALS_SEASON = 0;
const NOT_MONITORED = 'episódio não monitorado';

/** What a season or episode row can do; implemented by the detail page. */
export interface SeriesRowActions {
	toggleMonitored: (target: ActionTarget, monitored: boolean) => void;
	search: (target: ActionTarget) => void;
	openReleases: (target: ActionTarget, subject: string) => void;
	/** Opens the search filtered by Legenda EN; null without Lingarr, which would translate it. */
	openEnglishReleases: ((episodeId: number, subject: string) => void) | null;
	/** Opens the "Apagar do disco" confirmation. */
	requestDelete: (target: ActionTarget) => void;
	isDeleting: boolean;
	busyMonitorKey: string | null;
	busySearchKey: string | null;
}

interface EpisodesTableProps {
	seriesId: number;
	season: SeasonDetail;
	/** By episode id; an episode here shows its download instead of its state. */
	downloads: ReadonlyMap<number, EpisodeDownload>;
	/** By episode id; only episodes with a file have them. */
	subtitles: ReadonlyMap<number, EpisodeSubtitles>;
	/** Episodes whose file has no pt-BR subtitle. */
	withoutPortuguese: ReadonlySet<number>;
	/** Null when the series has no "Fonte dublada". */
	site: SiteRows | null;
	actions: SeriesRowActions;
}

/**
 * Episodes of one season with their state or download, their subtitles, a monitor switch, the two search actions and delete when there is a file.
 * @example <EpisodesTable seriesId={1} season={season} downloads={downloads} subtitles={subtitles} withoutPortuguese={ids} site={site} actions={actions} />
 */
export function EpisodesTable({ seriesId, season, downloads, subtitles, withoutPortuguese, site, actions }: EpisodesTableProps) {
	return (
		<Table>
			<thead>
				<tr>
					<Th>Episódio</Th>
					<Th>Título</Th>
					<Th>Exibição</Th>
					<Th>Situação</Th>
					<Th>Monitorado</Th>
					<Th className='w-36'>Ações</Th>
				</tr>
			</thead>
			<tbody>
				{season.episodes.map((episode) => {
					const code = formatEpisodeCode(season.seasonNumber, episode.episodeNumber);
					const download = downloads.get(episode.id);
					const episodeSubtitles = episode.file && subtitles.get(episode.id);
					const siteDownload = site?.downloads.get(episode.id);
					const isSiteBusy = siteDownload !== undefined && isInProgress(siteDownload);
					const needsTranslation = episode.state === 'missing' || withoutPortuguese.has(episode.id);
					const target: ActionTarget = { kind: 'episode', episodeId: episode.id };
					return (
						<tr key={episode.id}>
							<Td className='font-mono'>{code}</Td>
							<Td>
								{episode.title}
								{episodeSubtitles && <SubtitlesLine seriesId={seriesId} code={code} subtitles={episodeSubtitles} />}
								{site && siteDownload && <SiteDownloadLine code={code} download={siteDownload} isRetryDisabled={site.isAsking || site.blockedReason !== undefined || !episode.monitored} onRetry={() => site.download(episode.id)} />}
							</Td>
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
									{needsTranslation && actions.openEnglishReleases && (
										<TranslatedDownloadAction
											subject={code}
											onOpen={() => actions.openEnglishReleases?.(episode.id, code)}
											blockedReason={download && ALREADY_DOWNLOADING}
										/>
									)}
									{site && episode.state === 'missing' && season.seasonNumber !== SPECIALS_SEASON && (
										<SiteDownloadAction
											subject={code}
											onDownload={() => site.download(episode.id)}
											blockedReason={download || isSiteBusy ? ALREADY_DOWNLOADING : episode.monitored ? site.blockedReason : NOT_MONITORED}
										/>
									)}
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
