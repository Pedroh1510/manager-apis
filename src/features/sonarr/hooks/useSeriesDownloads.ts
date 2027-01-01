import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { seriesSubtitlesKey } from '../lib/queryKeys';
import { fetchSeriesQueue } from '../services/api';
import type { EpisodeDownload } from '../services/types';

const DOWNLOADS_REFRESH_MS = 15_000;
const NO_DOWNLOADS: EpisodeDownload[] = [];

/**
 * The downloads of a series by episode id, every 15s while there is one. Empty when the queue cannot be read, since
 * the page works without it. An episode that leaves the queue refreshes the series: its file has probably arrived.
 * @example useSeriesDownloads(1).get(episode.id)?.state // 'downloading'
 */
export function useSeriesDownloads(seriesId: number): ReadonlyMap<number, EpisodeDownload> {
	const queryClient = useQueryClient();
	const { data = NO_DOWNLOADS } = useQuery({
		queryKey: ['sonarr', 'series', seriesId, 'queue'],
		queryFn: () => fetchSeriesQueue(seriesId),
		refetchInterval: ({ state }) => (state.data?.length ? DOWNLOADS_REFRESH_MS : false)
	});

	const previous = useRef({ seriesId, downloads: data });
	useEffect(() => {
		const { seriesId: previousId, downloads } = previous.current;
		previous.current = { seriesId, downloads: data };
		const hasLeft = downloads.some(({ episodeId }) => !data.some((download) => download.episodeId === episodeId));
		if (previousId !== seriesId || !hasLeft) return;
		void queryClient.invalidateQueries({ queryKey: ['sonarr', 'series', seriesId], exact: true });
		void queryClient.invalidateQueries({ queryKey: seriesSubtitlesKey(seriesId) });
	}, [data, queryClient, seriesId]);

	return new Map(data.map((download) => [download.episodeId, download]));
}
