import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { seriesSubtitlesKey } from '../../sonarr/lib/queryKeys';
import { describeBlock } from '../lib/describeBlock';
import { fetchSiteDownloads, requestDownload, stopDownloads } from '../services/api';
import type { DownloadRequest, DubbedSource, SiteDownload, SiteDownloads } from '../services/types';
import { downloadsOverviewKey, siteDownloadsKey } from './queryKeys';
import { useIsDubbedSourceOn } from './useIsDubbedSourceOn';
import { useSeriesLink } from './useSeriesLink';

const REFRESH_MS = 2000;
const NO_DOWNLOADS: SiteDownloads = { episodes: [], stopped: null, blocked: { fenixflix: null, animesfhd: null } };
/** Longest wait a browser timer takes. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** @example downloads.episodes.filter(isInProgress).length */
export const isInProgress = ({ state }: SiteDownload) => state !== 'refused' && state !== 'failed' && state !== 'unavailable';

/** While a download goes on, every 2s; during a block, once the first one ends; else never. */
function refreshDelay({ episodes, blocked }: SiteDownloads): number | false {
	if (episodes.some(isInProgress)) return REFRESH_MS;
	const ends = Object.values(blocked).flatMap((block) => (block ? [Date.parse(block.until)] : []));
	return ends.length > 0 ? Math.min(Math.max(Math.min(...ends) - Date.now(), REFRESH_MS), MAX_TIMER_MS) : false;
}

/**
 * The dubbed downloads of a series, every 2s while there is one going on. The queue lives in the server, so it goes on
 * with the page closed. `blocked` tells whether each source may be asked.
 * @example const { episodes, stopped, blocked } = useSiteDownloads(series.id)
 */
export function useSiteDownloads(seriesId: number): SiteDownloads {
	const isOn = useIsDubbedSourceOn(seriesId);
	const { data = NO_DOWNLOADS } = useQuery({
		queryKey: siteDownloadsKey(seriesId),
		queryFn: () => fetchSiteDownloads(seriesId),
		enabled: isOn,
		refetchInterval: ({ state }) => (state.data ? refreshDelay(state.data) : false)
	});
	return isOn ? data : NO_DOWNLOADS;
}

export function useSiteDownloadActions(seriesId: number) {
	const queryClient = useQueryClient();
	const toast = useToast();
	const options = {
		onError: (error: unknown) => toast.error(getApiErrorMessage(error)),
		onSettled: () =>
			Promise.all([
				queryClient.invalidateQueries({ queryKey: siteDownloadsKey(seriesId) }),
				queryClient.invalidateQueries({ queryKey: downloadsOverviewKey })
			])
	};
	const request = useMutation({ mutationFn: (wanted: DownloadRequest) => requestDownload(seriesId, wanted), ...options });
	const stop = useMutation({ mutationFn: () => stopDownloads(seriesId), ...options });
	return { download: request.mutate, isAsking: request.isPending, stop: () => stop.mutate(), isStopping: stop.isPending };
}

/** What tells where the downloads of a series start. */
export interface DubbedSeries {
	id: number;
	/** Without one, only AnimesFHD serves it. */
	imdbId: string | null;
}

/**
 * Where the downloads of a series start and why that source cannot be asked now; `source` is null when it has none.
 * @example const { source, blockedReason } = useFirstSource(series)
 */
export function useFirstSource({ id, imdbId }: DubbedSeries): { source: DubbedSource | null; blockedReason?: string } {
	const isLinked = Boolean(useSeriesLink(id).data);
	const { blocked } = useSiteDownloads(id);
	const source = imdbId !== null ? 'fenixflix' : isLinked ? 'animesfhd' : null;
	const block = source && blocked[source];
	return { source, blockedReason: source && block ? describeBlock(source, block) : undefined };
}

/** What the episode rows need of the "Fonte dublada". */
export interface SiteRows {
	/** By episode id. */
	downloads: ReadonlyMap<number, SiteDownload>;
	download: (episodeId: number) => void;
	isAsking: boolean;
	/** Why nothing can be asked now. */
	blockedReason?: string;
}

/**
 * Null when the series has no source to download from. An episode that leaves the downloads refreshes the series: its file has arrived.
 * @example const site = useSiteRows(series)
 */
export function useSiteRows(series: DubbedSeries): SiteRows | null {
	const seriesId = series.id;
	const queryClient = useQueryClient();
	const isOn = useIsDubbedSourceOn(seriesId);
	const { source, blockedReason } = useFirstSource(series);
	const { episodes } = useSiteDownloads(seriesId);
	const { download, isAsking } = useSiteDownloadActions(seriesId);

	const previous = useRef({ seriesId, episodes });
	useEffect(() => {
		const { seriesId: previousId, episodes: before } = previous.current;
		previous.current = { seriesId, episodes };
		const hasLeft = before.some(({ episodeId }) => !episodes.some((item) => item.episodeId === episodeId));
		if (previousId !== seriesId || !hasLeft) return;
		void queryClient.invalidateQueries({ queryKey: ['sonarr', 'series', seriesId], exact: true });
		void queryClient.invalidateQueries({ queryKey: seriesSubtitlesKey(seriesId) });
	}, [episodes, queryClient, seriesId]);

	if (!isOn || !source) return null;
	return { downloads: new Map(episodes.map((item) => [item.episodeId, item])), download: (episodeId) => download({ episodeId }), isAsking, blockedReason };
}
