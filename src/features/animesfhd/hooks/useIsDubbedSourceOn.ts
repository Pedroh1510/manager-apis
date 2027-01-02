import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { useIsDubbedMode } from '../../sonarr/hooks/useIsDubbedMode';

/**
 * Whether the "Fonte dublada" shows for a series: the server has it on and the series is in the dubbed mode.
 * @example if (!useIsDubbedSourceOn(series.id)) return null
 */
export function useIsDubbedSourceOn(seriesId: number): boolean {
	const isDubbed = useIsDubbedMode(seriesId);
	return useServerConfig().data?.animesfhd === true && isDubbed;
}
