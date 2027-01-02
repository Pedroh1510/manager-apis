import { useQuery } from '@tanstack/react-query';
import { fetchDownloadsOverview } from '../services/api';
import type { DownloadsOverview } from '../services/types';
import { downloadsOverviewKey } from './queryKeys';
import { isInProgress } from './useSiteDownloads';

const REFRESH_MS = 3000;

const isChanging = ({ sources, items }: DownloadsOverview) => sources.some(({ state }) => state !== 'normal') || items.some(isInProgress);

/**
 * The queue of dubbed episodes of the whole server, every 3s while something is going on or a source is blocked; idle, only
 * when the screen opens, gets the focus back or asks for it.
 * @example const { data, refetch } = useDownloadsOverview()
 */
export function useDownloadsOverview() {
	return useQuery({
		queryKey: downloadsOverviewKey,
		queryFn: fetchDownloadsOverview,
		staleTime: 0,
		refetchInterval: ({ state }) => (state.data && isChanging(state.data) ? REFRESH_MS : false)
	});
}
