import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { deleteSeriesLink, fetchLinkPreview, fetchSeriesLink, saveSeriesLink, searchEntries } from '../services/api';
import { seriesLinkKey, siteDownloadsKey } from './queryKeys';

/**
 * The "Série no AnimesFHD" of a series; `data` is null without a link and undefined while loading or when the
 * integration is off.
 * @example const { data: link } = useSeriesLink(series.id)
 */
export function useSeriesLink(seriesId: number) {
	const isOn = useServerConfig().data?.animesfhd === true;
	return useQuery({ queryKey: seriesLinkKey(seriesId), queryFn: () => fetchSeriesLink(seriesId), enabled: isOn });
}

/** A refusal of any request pauses them all, and the pause comes with the downloads. */
function useReadBlockAgain(seriesId: number) {
	const queryClient = useQueryClient();
	return () => queryClient.invalidateQueries({ queryKey: siteDownloadsKey(seriesId) });
}

/** On request, not while typing: each one may ask the site. */
export function useSearchEntries(seriesId: number) {
	const onError = useReadBlockAgain(seriesId);
	return useMutation({ mutationFn: ({ text, refresh = false }: { text: string; refresh?: boolean }) => searchEntries(text, { refresh }), onError });
}

export function usePreviewLink(seriesId: number) {
	const onError = useReadBlockAgain(seriesId);
	return useMutation({ mutationFn: ({ entryId, refresh = false }: { entryId: string; refresh?: boolean }) => fetchLinkPreview(seriesId, entryId, { refresh }), onError });
}

/**
 * "Atualizar" of a linked series: the server reads the episode list again, for the next downloads.
 * @example const refresh = useRefreshEntry(series.id); refresh.mutate(link.entryId)
 */
export function useRefreshEntry(seriesId: number) {
	const toast = useToast();
	const readBlockAgain = useReadBlockAgain(seriesId);
	return useMutation({
		mutationFn: (entryId: string) => fetchLinkPreview(seriesId, entryId, { refresh: true }),
		onSuccess: ({ matches }) => toast.success(`Lista atualizada: ${matches.length === 1 ? '1 episódio' : `${matches.length} episódios`} no AnimesFHD`),
		onError: (error: unknown) => {
			toast.error(getApiErrorMessage(error));
			return readBlockAgain();
		}
	});
}

/** The form shows the error, next to the preview. */
export function useSaveSeriesLink(seriesId: number) {
	const queryClient = useQueryClient();
	const onError = useReadBlockAgain(seriesId);
	return useMutation({
		mutationFn: (entryId: string) => saveSeriesLink(seriesId, entryId),
		onError,
		onSuccess: () => queryClient.invalidateQueries({ queryKey: seriesLinkKey(seriesId) })
	});
}

export function useDeleteSeriesLink(seriesId: number) {
	const queryClient = useQueryClient();
	const toast = useToast();
	return useMutation({
		mutationFn: () => deleteSeriesLink(seriesId),
		onError: (error: unknown) => toast.error(getApiErrorMessage(error)),
		onSettled: () =>
			Promise.all([
				queryClient.invalidateQueries({ queryKey: seriesLinkKey(seriesId) }),
				queryClient.invalidateQueries({ queryKey: siteDownloadsKey(seriesId) })
			])
	});
}
