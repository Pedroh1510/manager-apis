import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { describeDeletion, type DeleteTarget } from '../lib/deletion';
import { deleteEpisodeFile, deleteSeasonFiles, deleteSeries } from '../services/api';
import type { SeriesDetail } from '../services/types';

const SERIES_KEY = ['sonarr', 'series'];

interface Deletion {
	target: DeleteTarget;
	/** Taken when sent: a refetch during a long deletion would already show the episode without its file. */
	name: string;
	keepMonitored: boolean;
}

function sendDeletion(seriesId: number, { target, keepMonitored }: Deletion): Promise<void> {
	if (target.kind === 'episode') return deleteEpisodeFile(target.episodeId, keepMonitored);
	if (target.kind === 'season') return deleteSeasonFiles(seriesId, target.seasonNumber, keepMonitored);
	return deleteSeries(seriesId);
}

/**
 * Deletes an episode, a season or the whole series; a deleted series leads back to the library.
 * @example const { remove, isDeleting } = useDeleteFromDisk(series)
 */
export function useDeleteFromDisk(series: SeriesDetail) {
	const queryClient = useQueryClient();
	const toast = useToast();
	const navigate = useNavigate();

	const mutation = useMutation({
		mutationFn: (deletion: Deletion) => sendDeletion(series.id, deletion),
		onSuccess: (_data, { target, name }) => {
			if (target.kind === 'series') return toast.success(`Série ${name} apagada`);
			toast.success(`${name}: arquivos na Lixeira por 7 dias`);
		},
		onError: (error: unknown) => toast.error(getApiErrorMessage(error)),
		// After a failure too: Sonarr may have deleted files before it failed.
		onSettled: (_data, error, { target }) => {
			const isSeriesGone = target.kind === 'series' && !error;
			// This page is still mounted here; refetching a series that is gone would flash "não encontrada".
			const isGoneDetail = (queryKey: readonly unknown[]) => isSeriesGone && queryKey[2] === series.id;
			void queryClient.invalidateQueries({ queryKey: SERIES_KEY, predicate: ({ queryKey }) => !isGoneDetail(queryKey) });
			void queryClient.invalidateQueries({ queryKey: ['sonarr', 'missing'] });
			void queryClient.invalidateQueries({ queryKey: ['sonarr', 'calendar'] });
			if (isSeriesGone) void queryClient.invalidateQueries({ queryKey: [...SERIES_KEY, series.id], refetchType: 'none' });
		}
	});

	const remove = (target: DeleteTarget, keepMonitored: boolean) =>
		mutation.mutate(
			{ target, keepMonitored, name: describeDeletion(series, target).name },
			// Per call, so it does not pull back someone who already left the page.
			{ onSuccess: () => { if (target.kind === 'series') navigate('/sonarr', { replace: true }); } }
		);

	return { remove, isDeleting: mutation.isPending };
}
