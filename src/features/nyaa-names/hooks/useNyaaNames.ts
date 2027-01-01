import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { createNyaaName, deleteNyaaName, fetchNyaaNames, previewNyaaName } from '../services/api';
import type { NyaaNameInput } from '../services/types';

const nyaaNamesKey = (tvdbId: number) => ['nyaa-names', tvdbId];

/** @example const { data } = useNyaaNames(series.tvdbId) */
export function useNyaaNames(tvdbId: number) {
	return useQuery({ queryKey: nyaaNamesKey(tvdbId), queryFn: () => fetchNyaaNames(tvdbId) });
}

/** Runs on request, not while typing: each one reads every stored release. */
export function usePreviewNyaaName() {
	return useMutation({ mutationFn: (name: string) => previewNyaaName(name) });
}

/** The form shows the error, next to the name that caused it. */
export function useCreateNyaaName(tvdbId: number) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (input: NyaaNameInput) => createNyaaName(input),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: nyaaNamesKey(tvdbId) })
	});
}

/** Refreshes after a failure too, because a 404 means the name is already gone. */
export function useDeleteNyaaName(tvdbId: number) {
	const queryClient = useQueryClient();
	const toast = useToast();
	return useMutation({
		mutationFn: (id: number) => deleteNyaaName(id),
		onError: (error: unknown) => toast.error(getApiErrorMessage(error)),
		onSettled: () => queryClient.invalidateQueries({ queryKey: nyaaNamesKey(tvdbId) })
	});
}
