import type { AnimeSeasonItem, SituationsById } from '../services/types';
import type { SonarrFilter } from './seasonParams';

/**
 * "No Sonarr" is only the certain match of a monitored season; anything still needing action is "Fora".
 * @example filterBySituation(items, situations, 'outside')
 */
export function filterBySituation(items: AnimeSeasonItem[], situations: SituationsById, filter: SonarrFilter): AnimeSeasonItem[] {
	if (filter === 'all') return items;
	return items.filter(({ id }) => (situations[id]?.kind === 'inSonarr') === (filter === 'inSonarr'));
}
