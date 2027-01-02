import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { getApiErrorStatus } from '../../../lib/apiError';
import { AnimesFhdSection } from '../../animesfhd/components/AnimesFhdSection';
import { useSiteRows } from '../../animesfhd/hooks/useSiteDownloads';
import { NyaaNamesSection } from '../../nyaa-names/components/NyaaNamesSection';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { TranslationBadge } from '../../translations/components/TranslationBadge';
import { useSeriesTranslations } from '../../translations/hooks/useTranslations';
import { AlternateTitlesLine } from '../components/AlternateTitlesLine';
import { DeleteDialog } from '../components/DeleteDialog';
import type { SeriesRowActions } from '../components/EpisodesTable';
import { LanguageModeSelect } from '../components/LanguageModeSelect';
import { ReleasesDrawer } from '../components/ReleasesDrawer';
import { SeasonSection } from '../components/SeasonSection';
import { SeriesPoster } from '../components/SeriesPoster';
import { SeriesStatusBadge } from '../components/SeriesStatusBadge';
import { SonarrError } from '../components/SonarrError';
import { SubtitleSummaryLine } from '../components/SubtitleSummaryLine';
import { useDeleteFromDisk } from '../hooks/useDeleteFromDisk';
import { useGoBack } from '../hooks/useGoBack';
import { useSeriesDetail } from '../hooks/useSeries';
import { useSeriesDownloads } from '../hooks/useSeriesDownloads';
import { useSeriesSubtitles } from '../hooks/useSeriesSubtitles';
import { useSeriesActions, type ActionTarget } from '../hooks/useSeriesActions';
import { describeDeletion, type DeleteTarget } from '../lib/deletion';
import { formatBytes } from '../lib/formatSeries';
import { episodesWithoutPortuguese } from '../lib/subtitles';
import type { ReleaseQuery, ReleaseSearch, SeriesDetail } from '../services/types';

const HTTP_NOT_FOUND = 404;

function BackButton() {
	const goBack = useGoBack();
	return (
		<button
			type='button'
			onClick={goBack}
			className={`rounded-sm text-xs text-text-muted hover:text-text ${FOCUS_RING}`}
		>
			← Voltar
		</button>
	);
}

/** Mostly reached by going forward to a series after deleting it. */
function SeriesDeleted() {
	return (
		<div className='space-y-2 py-8 text-center'>
			<p className='text-sm text-text'>Série apagada</p>
			<Link to='/sonarr' className={`text-sm text-accent hover:underline ${FOCUS_RING}`}>
				Voltar para Séries
			</Link>
		</div>
	);
}

/** Shown only with SONARR_UPLOAD_DIR set: opens the import screen with this series preselected (decision Q4). */
function UploadShortcut({ seriesId }: { seriesId: number }) {
	if (useServerConfig().data?.sonarrUpload !== true) return null;
	return (
		<Link
			to={`/sonarr/importar?serie=${seriesId}`}
			className={`inline-flex h-7 items-center rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-text hover:bg-surface-raised ${FOCUS_RING}`}
		>
			Enviar arquivos
		</Link>
	);
}

interface SeriesHeaderProps {
	series: SeriesDetail;
	isDeleting: boolean;
	onDelete: () => void;
}

function SeriesHeader({ series, isDeleting, onDelete }: SeriesHeaderProps) {
	const translation = useSeriesTranslations().get(series.id);
	return (
		<header className='flex gap-5'>
			<SeriesPoster seriesId={series.id} title={series.title} className='w-32 shrink-0 self-start' />
			<div className='min-w-0 space-y-2'>
				<h1 className='text-xl font-semibold tracking-tight text-text'>{series.title}</h1>
				<AlternateTitlesLine titles={series.alternateTitles} />
				<p className='flex flex-wrap items-center gap-2 text-sm text-text-muted'>
					<span>{series.year}</span>
					{series.network && <span>{series.network}</span>}
					<SeriesStatusBadge status={series.status} />
					<TranslationBadge state={translation} />
				</p>
				{series.overview && <p className='max-w-3xl text-sm text-text'>{series.overview}</p>}
				<p className='flex gap-4 font-mono text-xs text-text-subtle'>
					<span>{formatBytes(series.sizeOnDisk)}</span>
					<span>{`${series.episodeFileCount}/${series.episodeCount} episódios`}</span>
				</p>
				<SubtitleSummaryLine series={series} />
				<div className='flex flex-wrap items-center gap-x-4 gap-y-2'>
					<UploadShortcut seriesId={series.id} />
					<LanguageModeSelect seriesId={series.id} />
					<Button size='sm' variant='ghost' disabled={isDeleting} onClick={onDelete}>
						Apagar série
					</Button>
				</div>
			</div>
		</header>
	);
}

/** Only the first (newest) season starts open; each header toggles its own season. */
function SeasonList({ series, actions }: { series: SeriesDetail; actions: SeriesRowActions }) {
	const downloads = useSeriesDownloads(series.id);
	const { data: subtitles } = useSeriesSubtitles(series);
	const subtitlesByEpisode = new Map(subtitles?.episodes.map((item) => [item.episodeId, item]));
	const site = useSiteRows(series.id);
	const withoutPortuguese = episodesWithoutPortuguese(subtitles);
	const [openSeasons, setOpenSeasons] = useState(() => new Set(series.seasons.slice(0, 1).map((s) => s.seasonNumber)));
	const toggle = (seasonNumber: number) =>
		setOpenSeasons((current) => {
			const next = new Set(current);
			if (next.has(seasonNumber)) next.delete(seasonNumber);
			else next.add(seasonNumber);
			return next;
		});
	return (
		<div className='space-y-3'>
			{series.seasons.map((season) => (
				<SeasonSection
					key={season.seasonNumber}
					seriesId={series.id}
					season={season}
					isOpen={openSeasons.has(season.seasonNumber)}
					onToggle={() => toggle(season.seasonNumber)}
					downloads={downloads}
					subtitles={subtitlesByEpisode}
					withoutPortuguese={withoutPortuguese}
					site={site}
					actions={actions}
				/>
			))}
		</div>
	);
}

/**
 * One series: header, then seasons newest first with their episodes and state.
 * @example <Route path='sonarr/:seriesId' element={<SeriesDetailPage />} />
 */
export function SeriesDetailPage() {
	const seriesId = Number(useParams().seriesId);
	const { data, error, isPending } = useSeriesDetail(seriesId);
	if (isPending && !error) return <LoadingSpinner />;
	if (getApiErrorStatus(error) === HTTP_NOT_FOUND) return <SeriesDeleted />;
	if (error && !data) return <SonarrError error={error} />;
	if (!data) return null;
	return <SeriesDetailContent series={data} />;
}

function toReleaseQuery(seriesId: number, target: ActionTarget): ReleaseQuery {
	return target.kind === 'episode' ? { episodeId: target.episodeId } : { seriesId, seasonNumber: target.seasonNumber };
}

function SeriesDetailContent({ series }: { series: SeriesDetail }) {
	const { toggleMonitored, search, busyMonitorKey, busySearchKey } = useSeriesActions(series.id);
	const [releaseSearch, setReleaseSearch] = useState<ReleaseSearch | null>(null);
	const isLingarrOn = useServerConfig().data?.lingarr === true;
	const { remove, isDeleting } = useDeleteFromDisk(series);
	const [pendingDelete, setPendingDelete] = useState<DeleteTarget | null>(null);
	const actions: SeriesRowActions = {
		toggleMonitored,
		search,
		busyMonitorKey,
		busySearchKey,
		requestDelete: setPendingDelete,
		isDeleting,
		openReleases: (target, subject) => setReleaseSearch({ query: toReleaseQuery(series.id, target), subject }),
		openEnglishReleases: isLingarrOn
			? (episodeId, subject) => setReleaseSearch({ query: { episodeId }, subject, translate: { seriesId: series.id, episodeId } })
			: null
	};
	return (
		<>
			<div className='mx-auto max-w-6xl space-y-6'>
				<BackButton />
				<SeriesHeader series={series} isDeleting={isDeleting} onDelete={() => setPendingDelete({ kind: 'series' })} />
				<NyaaNamesSection key={series.id} series={series} />
				<AnimesFhdSection key={`animesfhd-${series.id}`} seriesId={series.id} seriesTitle={series.title} />
				<SeasonList series={series} actions={actions} />
				<ReleasesDrawer search={releaseSearch} onClose={() => setReleaseSearch(null)} />
			</div>
			{pendingDelete && (
				<DeleteDialog
					summary={describeDeletion(series, pendingDelete)}
					isSeries={pendingDelete.kind === 'series'}
					onCancel={() => setPendingDelete(null)}
					onConfirm={(keepMonitored) => {
						remove(pendingDelete, keepMonitored);
						setPendingDelete(null);
					}}
				/>
			)}
		</>
	);
}
