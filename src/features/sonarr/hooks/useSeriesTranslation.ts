import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useErrorToast } from '../../../components/ui/useErrorToast';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { fetchSeriesTranslation, setSeriesTranslation } from '../services/api';

/**
 * Whether the series gets automatic pt-BR subtitles, and the switch for it; the server's answer is the state shown.
 * @example const { translation, setEnabled, isSaving } = useSeriesTranslation(seriesId)
 */
export function useSeriesTranslation(seriesId: number) {
	const queryClient = useQueryClient();
	const toast = useToast();
	const queryKey = ['lingarr', 'series', seriesId];
	const { data, error } = useQuery({ queryKey, queryFn: () => fetchSeriesTranslation(seriesId) });
	useErrorToast(error);

	const mutation = useMutation({
		mutationFn: (enabled: boolean) => setSeriesTranslation(seriesId, enabled),
		onSuccess: (saved, enabled) => {
			queryClient.setQueryData(queryKey, saved);
			toast.success(enabled ? 'Tradução pt-BR ativada' : 'Tradução pt-BR desativada');
		},
		onError: (failure) => toast.error(getApiErrorMessage(failure))
	});

	return { translation: data, hasReadError: error !== null, setEnabled: mutation.mutate, isSaving: mutation.isPending };
}
