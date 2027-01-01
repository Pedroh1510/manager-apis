import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { seriesSubtitlesKey } from '../lib/queryKeys';
import { fetchSeriesSubtitles, translateEpisode } from '../services/api';
import type { SeriesDetail, SeriesSubtitles } from '../services/types';

/**
 * The subtitles of a series. Each read lists its folder on the server, so it happens when the page opens and after a
 * change made on it, never by polling or on window focus.
 * @example const { data } = useSeriesSubtitles(series)
 */
export function useSeriesSubtitles(series: SeriesDetail) {
	return useQuery({
		queryKey: seriesSubtitlesKey(series.id),
		queryFn: () => fetchSeriesSubtitles(series.id),
		enabled: series.seasons.some(({ episodes }) => episodes.some(({ file }) => file)),
		staleTime: 0,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false
	});
}

/**
 * Asks for the translation of one episode. Lingarr may take minutes to list the request, because it extracts the
 * subtitle first, so an accepted one shows as queued until the page opens again.
 * @example const { mutate, isPending, error } = useTranslateEpisode(seriesId, episodeId)
 */
export function useTranslateEpisode(seriesId: number, episodeId: number) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => translateEpisode(seriesId, episodeId),
		onSuccess: () =>
			queryClient.setQueryData<SeriesSubtitles>(seriesSubtitlesKey(seriesId), (current) =>
				current && {
					...current,
					episodes: current.episodes.map((item) => (item.episodeId === episodeId ? { ...item, pt: 'queued', canTranslate: false } : item))
				}
			)
	});
}
