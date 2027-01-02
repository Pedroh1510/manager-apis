import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { seriesSubtitlesKey } from '../../sonarr/lib/queryKeys';
import { fetchSiteDownloads, requestDownload, stopDownloads } from '../services/api';
import type { DownloadRequest, SiteDownload, SiteDownloads } from '../services/types';
import { siteDownloadsKey } from './queryKeys';
import { useSeriesLink } from './useSeriesLink';

const REFRESH_MS = 2000;
const NO_DOWNLOADS: SiteDownloads = { episodes: [], stopped: null };

/** @example downloads.episodes.filter(isInProgress).length */
export const isInProgress = ({ state }: SiteDownload) => state !== 'refused' && state !== 'failed';

/**
 * The AnimesFHD downloads of a linked series, every 2s while there is one going on. The queue lives in the server, so
 * it goes on with the page closed.
 * @example const { episodes, stopped } = useSiteDownloads(series.id)
 */
export function useSiteDownloads(seriesId: number): SiteDownloads {
	const isLinked = Boolean(useSeriesLink(seriesId).data);
	const { data = NO_DOWNLOADS } = useQuery({
		queryKey: siteDownloadsKey(seriesId),
		queryFn: () => fetchSiteDownloads(seriesId),
		enabled: isLinked,
		refetchInterval: ({ state }) => (state.data?.episodes.some(isInProgress) ? REFRESH_MS : false)
	});
	return isLinked ? data : NO_DOWNLOADS;
}

export function useSiteDownloadActions(seriesId: number) {
	const queryClient = useQueryClient();
	const toast = useToast();
	const options = {
		onError: (error: unknown) => toast.error(getApiErrorMessage(error)),
		onSettled: () => queryClient.invalidateQueries({ queryKey: siteDownloadsKey(seriesId) })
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
}

/**
 * Null when the series is not linked. An episode that leaves the downloads refreshes the series: its file has arrived.
 * @example const site = useSiteRows(series.id)
 */
export function useSiteRows(seriesId: number): SiteRows | null {
	const queryClient = useQueryClient();
	const isLinked = Boolean(useSeriesLink(seriesId).data);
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

	if (!isLinked) return null;
	return { downloads: new Map(episodes.map((item) => [item.episodeId, item])), download: (episodeId) => download({ episodeId }), isAsking };
}
