import { serverHttp } from '../../../lib/http';
import type { AnimeSeasonList, AnimeType, SeasonName, SituationsById } from './types';

export async function fetchAnimeSeason(year: number, season: SeasonName, type: AnimeType): Promise<AnimeSeasonList> {
	const { data } = await serverHttp.get<AnimeSeasonList>(`/anime/seasons/${year}/${season}`, { params: { type } });
	return data;
}

export async function fetchUpcomingAnime(type: AnimeType): Promise<AnimeSeasonList> {
	const { data } = await serverHttp.get<AnimeSeasonList>('/anime/seasons/upcoming', { params: { type } });
	return data;
}

export async function fetchSeasonSituations(year: number, season: SeasonName, type: AnimeType): Promise<SituationsById> {
	const { data } = await serverHttp.get<{ situations: SituationsById }>(`/anime/seasons/${year}/${season}/sonarr`, { params: { type } });
	return data.situations;
}

export async function fetchUpcomingSituations(type: AnimeType): Promise<SituationsById> {
	const { data } = await serverHttp.get<{ situations: SituationsById }>('/anime/seasons/upcoming/sonarr', { params: { type } });
	return data.situations;
}
