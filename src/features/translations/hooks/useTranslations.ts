import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { cancelTranslation, fetchNothingToTranslate, fetchSeriesTranslations, fetchTranslationQueue, fetchTranslatorStatus, retryTranslation } from '../services/api';
import type { SeriesTranslation, TranslationQueue } from '../services/types';

const ACTIVE_POLL_MS = 10_000;
const IDLE_POLL_MS = 60_000;
/** Prefix of every query of this feature. */
export const TRANSLATIONS_QUERY_KEY = ['translations'];
const SERIES_QUERY_KEY = [...TRANSLATIONS_QUERY_KEY, 'series'];

/** @example hasPendingWork(queue) // true with anything queued or being translated */
export function hasPendingWork(queue: TranslationQueue | undefined): boolean {
	return queue !== undefined && queue.queued.length + queue.translating.length > 0;
}

/**
 * The whole queue, every 10s while there is work and every 60s otherwise.
 * @example const { data } = useTranslationQueue()
 */
export function useTranslationQueue() {
	return useQuery({
		queryKey: [...TRANSLATIONS_QUERY_KEY, 'queue'],
		queryFn: fetchTranslationQueue,
		refetchInterval: ({ state }) => (hasPendingWork(state.data) ? ACTIVE_POLL_MS : IDLE_POLL_MS)
	});
}

/** The server looks for new files every 30 min, so the slow poll is plenty. */
export function useNothingToTranslate() {
	return useQuery({ queryKey: [...TRANSLATIONS_QUERY_KEY, 'nothing-to-translate'], queryFn: fetchNothingToTranslate, refetchInterval: IDLE_POLL_MS });
}

/** The server itself asks Ollama at most once a minute. */
export function useTranslatorStatus() {
	return useQuery({ queryKey: [...TRANSLATIONS_QUERY_KEY, 'translator'], queryFn: fetchTranslatorStatus, refetchInterval: IDLE_POLL_MS });
}

/**
 * The translation badge by series id; empty without Lingarr or when it fails, since the badge is only a detail.
 * @example useSeriesTranslations().get(series.id) // 'translating'
 */
export function useSeriesTranslations(): ReadonlyMap<number, SeriesTranslation> {
	const isEnabled = useServerConfig().data?.lingarr === true;
	const { data = [] } = useQuery({
		queryKey: SERIES_QUERY_KEY,
		queryFn: fetchSeriesTranslations,
		enabled: isEnabled,
		refetchInterval: ({ state }) => (state.data?.some((item) => item.state === 'translating') ? ACTIVE_POLL_MS : IDLE_POLL_MS)
	});
	return new Map(data.map(({ seriesId, state }) => [seriesId, state]));
}

/**
 * Retry and cancel; both read the queue again even on failure, because a refusal means the queue on screen is old.
 * @example const { retry, cancel, busyId } = useTranslationActions()
 */
export function useTranslationActions() {
	const queryClient = useQueryClient();
	const toast = useToast();
	const onError = (error: unknown) => toast.error(getApiErrorMessage(error));
	const onSettled = () => queryClient.invalidateQueries({ queryKey: TRANSLATIONS_QUERY_KEY });
	const retryMutation = useMutation({
		mutationFn: (id: number) => retryTranslation(id),
		onSuccess: () => toast.success('Tradução enviada de novo'),
		onError,
		onSettled
	});
	const cancelMutation = useMutation({
		mutationFn: (id: number) => cancelTranslation(id),
		onSuccess: () => toast.success('Tradução cancelada'),
		onError,
		onSettled
	});
	const running = [retryMutation, cancelMutation].find((mutation) => mutation.isPending);
	return { retry: retryMutation.mutate, cancel: cancelMutation.mutate, busyId: running?.variables ?? null };
}
