import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { fetchPendencies, setPendencyIgnored } from '../services/api';
import type { PendencyGroup, PendencyReport } from '../services/types';

/** One query for the page and the menu, so the two always show the same count. */
export const PENDENCIES_QUERY_KEY = ['pendencies'];
const COUNT_POLL_MS = 5 * 60_000;

/** Asks every service again each time the page opens. */
export function usePendencies() {
	return useQuery({ queryKey: PENDENCIES_QUERY_KEY, queryFn: fetchPendencies, refetchOnMount: 'always' });
}

/** For the menu, which is always on screen; undefined until the first answer. */
export function usePendencyCount(): number | undefined {
	return useQuery({ queryKey: PENDENCIES_QUERY_KEY, queryFn: fetchPendencies, refetchInterval: COUNT_POLL_MS }).data?.count;
}

function moveInGroup(group: PendencyGroup, key: string, ignored: boolean): PendencyGroup {
	const item = [...group.items, ...group.ignored].find((candidate) => candidate.key === key);
	if (!item) return group;
	const without = (list: PendencyGroup['items']) => list.filter((candidate) => candidate.key !== key);
	return { ...group, items: ignored ? without(group.items) : [...without(group.items), item], ignored: ignored ? [...without(group.ignored), item] : without(group.ignored) };
}

function moveInReport(report: PendencyReport, key: string, ignored: boolean): PendencyReport {
	const groups = report.groups.map((group) => moveInGroup(group, key, ignored));
	return { groups, count: groups.reduce((total, { items }) => total + items.length, 0) };
}

/**
 * Ignores a pendency or undoes it. The row moves once the server saved it, without asking every service again.
 * @example const { setIgnored, busyKey } = useIgnorePendency()
 */
export function useIgnorePendency() {
	const queryClient = useQueryClient();
	const toast = useToast();
	const mutation = useMutation({
		mutationFn: ({ key, ignored }: { key: string; ignored: boolean }) => setPendencyIgnored(key, ignored),
		onSuccess: async (_saved, { key, ignored }) => {
			// A read that started before the change would bring the old list back.
			await queryClient.cancelQueries({ queryKey: PENDENCIES_QUERY_KEY });
			queryClient.setQueryData<PendencyReport>(PENDENCIES_QUERY_KEY, (report) => report && moveInReport(report, key, ignored));
		},
		onError: (error) => toast.error(getApiErrorMessage(error))
	});
	return {
		setIgnored: (key: string, ignored: boolean) => mutation.mutate({ key, ignored }),
		busyKey: mutation.isPending ? mutation.variables.key : null
	};
}
