import { useQuery } from '@tanstack/react-query';
import { SEASON_SITUATIONS_QUERY_KEY } from '../../sonarr/lib/queryKeys';
import type { SeasonParams } from '../lib/seasonParams';
import { fetchSeasonSituations, fetchUpcomingSituations } from '../services/api';

/**
 * What the Sonarr library has of the chosen list; apart from the list so it is never stale.
 * @example const situations = useSonarrSituations(params, isSonarrOn)
 */
export function useSonarrSituations({ tab, year, season, type }: SeasonParams, isEnabled: boolean) {
	const isUpcoming = tab !== 'season';
	return useQuery({
		queryKey: [...SEASON_SITUATIONS_QUERY_KEY, ...(isUpcoming ? ['upcoming', type] : [year, season, type])],
		queryFn: () => (isUpcoming ? fetchUpcomingSituations(type) : fetchSeasonSituations(year, season, type)),
		enabled: isEnabled,
		// Coming back from adding a series must show it.
		staleTime: 0
	});
}
