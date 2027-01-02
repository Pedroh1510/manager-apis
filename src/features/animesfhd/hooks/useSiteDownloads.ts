import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { seriesSubtitlesKey } from '../../sonarr/lib/queryKeys';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { describeBlock } from '../lib/describeBlock';
import { fetchSiteDownloads, requestDownload, stopDownloads } from '../services/api';
import type { DownloadRequest, SiteDownload, SiteDownloads } from '../services/types';
import { downloadsOverviewKey, siteDownloadsKey } from './queryKeys';
import { useSeriesLink } from './useSeriesLink';

const REFRESH_MS = 2000;
const NO_DOWNLOADS: SiteDownloads = { episodes: [], stopped: null, blocked: null };
/** Longest wait a browser timer takes. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** @example downloads.episodes.filter(isInProgress).length */
export const isInProgress = ({ state }: SiteDownload) => state !== 'refused' && state !== 'failed';

/** While a download goes on, every 2s; during a block, once it ends; else never. */
function refreshDelay({ episodes, blocked }: SiteDownloads): number | false {
	if (episodes.some(isInProgress)) return REFRESH_MS;
	return blocked ? Math.min(Math.max(Date.parse(blocked.until) - Date.now(), REFRESH_MS), MAX_TIMER_MS) : false;
}

/**
 * The AnimesFHD downloads of a linked series, every 2s while there is one going on. The queue lives in the server, so
 * it goes on with the page closed. Without a link there are no downloads, but `blocked` still tells whether the site
 * may be asked.
 * @example const { episodes, stopped, blocked } = useSiteDownloads(series.id)
 */
export function useSiteDownloads(seriesId: number): SiteDownloads {
	const isOn = useServerConfig().data?.animesfhd === true;
	const isLinked = Boolean(useSeriesLink(seriesId).data);
	const { data = NO_DOWNLOADS } = useQuery({
		queryKey: siteDownloadsKey(seriesId),
		queryFn: () => fetchSiteDownloads(seriesId),
		enabled: isOn,
		refetchInterval: ({ state }) => (state.data ? refreshDelay(state.data) : false)
	});
	return isLinked ? data : { ...NO_DOWNLOADS, blocked: data.blocked };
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

/** What the episode rows need of AnimesFHD. */
export interface SiteRows {
	/** By episode id. */
	downloads: ReadonlyMap<number, SiteDownload>;
	download: (episodeId: number) => void;
	isAsking: boolean;
	/** Why nothing can be asked now. */
	blockedReason?: string;
}

/**
 * Null when the series is not linked. An episode that leaves the downloads refreshes the series: its file has arrived.
 * @example const site = useSiteRows(series.id)
 */
export function useSiteRows(seriesId: number): SiteRows | null {
	const queryClient = useQueryClient();
	const isLinked = Boolean(useSeriesLink(seriesId).data);
	const { episodes, blocked } = useSiteDownloads(seriesId);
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

	if (!isLinked) return null;
	return { downloads: new Map(episodes.map((item) => [item.episodeId, item])), download: (episodeId) => download({ episodeId }), isAsking, blockedReason: blocked ? describeBlock(blocked) : undefined };
}
