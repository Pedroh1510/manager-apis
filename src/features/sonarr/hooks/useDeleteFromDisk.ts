import { useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { describeDeletion, type DeleteTarget } from '../lib/deletion';
import { SEASON_SITUATIONS_QUERY_KEY, seriesSubtitlesKey } from '../lib/queryKeys';
import { deleteEpisodeFile, deleteSeasonFiles, deleteSeries } from '../services/api';
import type { SeriesDetail, SeriesSummary } from '../services/types';
import { useGoBack } from './useGoBack';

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
 * Deletes an episode, a season or the whole series; a deleted series leads back to the screen it was opened from.
 * @example const { remove, isDeleting } = useDeleteFromDisk(series)
 */
export function useDeleteFromDisk(series: SeriesDetail) {
	const queryClient = useQueryClient();
	const toast = useToast();
	const goBack = useGoBack();
	/** A ref, not mutation state: leaving can unmount the page before it renders the success. */
	const isSeriesDeleted = useRef(false);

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
			// This page is still mounted here; refetching a series that is gone would flash "Série apagada".
			const isGoneDetail = (queryKey: readonly unknown[]) => isSeriesGone && queryKey[2] === series.id;
			// The origin screen shows its cached data first, so the series must already be out of it.
			if (isSeriesGone) queryClient.setQueryData<SeriesSummary[]>(SERIES_KEY, (list) => list?.filter(({ id }) => id !== series.id));
			void queryClient.invalidateQueries({ queryKey: SERIES_KEY, predicate: ({ queryKey }) => !isGoneDetail(queryKey) });
			void queryClient.invalidateQueries({ queryKey: ['sonarr', 'missing'] });
			void queryClient.invalidateQueries({ queryKey: ['sonarr', 'calendar'] });
			if (!isSeriesGone) return void queryClient.invalidateQueries({ queryKey: seriesSubtitlesKey(series.id) });
			isSeriesDeleted.current = true;
			void queryClient.invalidateQueries({ queryKey: SEASON_SITUATIONS_QUERY_KEY });
			void queryClient.invalidateQueries({ queryKey: [...SERIES_KEY, series.id], refetchType: 'none' });
		}
	});

	// On leaving, not before: the page still reads it. Going forward to it must not show the old series.
	useEffect(() => () => {
		if (isSeriesDeleted.current) queryClient.removeQueries({ queryKey: [...SERIES_KEY, series.id] });
	}, [queryClient, series.id]);

	const remove = (target: DeleteTarget, keepMonitored: boolean) =>
		mutation.mutate(
			{ target, keepMonitored, name: describeDeletion(series, target).name },
			// Per call, so it does not pull back someone who already left the page.
			{ onSuccess: () => { if (target.kind === 'series') goBack(); } }
		);

	return { remove, isDeleting: mutation.isPending };
}
