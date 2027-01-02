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

/** On request, not while typing: each one asks the site. */
export function useSearchEntries() {
	return useMutation({ mutationFn: (text: string) => searchEntries(text) });
}

export function usePreviewLink(seriesId: number) {
	return useMutation({ mutationFn: (entryId: string) => fetchLinkPreview(seriesId, entryId) });
}

/** The form shows the error, next to the preview. */
export function useSaveSeriesLink(seriesId: number) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (entryId: string) => saveSeriesLink(seriesId, entryId),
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
