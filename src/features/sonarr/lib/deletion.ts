import type { EpisodeDetail, SeriesDetail } from '../services/types';
import { formatEpisodeCode, seasonLabel } from './formatSeries';

/** What "Apagar do disco" can act on. */
export type DeleteTarget = { kind: 'episode'; episodeId: number } | { kind: 'season'; seasonNumber: number } | { kind: 'series' };

export interface DeletionSummary {
	name: string;
	/** Episodes that lose their file. */
	episodeCount: number;
	/** Bytes, counting a file shared by several episodes once. */
	size: number;
}

function summarize(name: string, episodes: EpisodeDetail[]): DeletionSummary {
	const files = episodes.flatMap((episode) => episode.file ?? []);
	const sizesById = new Map(files.map((file) => [file.id, file.size]));
	return { name, episodeCount: files.length, size: [...sizesById.values()].reduce((total, size) => total + size, 0) };
}

/** Deleting one episode of a double-episode file takes the others along, so all of them are named. */
function summarizeEpisode(series: SeriesDetail, episodeId: number): DeletionSummary {
	const all = series.seasons.flatMap((season) => season.episodes.map((episode) => ({ season, episode })));
	const fileId = all.find(({ episode }) => episode.id === episodeId)?.episode.file?.id;
	const affected = all.filter(({ episode }) => fileId !== undefined && episode.file?.id === fileId);
	const codes = affected.map(({ season, episode }) => formatEpisodeCode(season.seasonNumber, episode.episodeNumber));
	return summarize(`${series.title} ${codes.join(' + ')}`, affected.map(({ episode }) => episode));
}

/**
 * Name, episode count and size the confirmation shows.
 * @example describeDeletion(wire, { kind: 'season', seasonNumber: 1 }) // { name: 'The Wire Temporada 1', episodeCount: 13, size: 5368709120 }
 */
export function describeDeletion(series: SeriesDetail, target: DeleteTarget): DeletionSummary {
	if (target.kind === 'episode') return summarizeEpisode(series, target.episodeId);
	if (target.kind === 'series') return summarize(series.title, series.seasons.flatMap((season) => season.episodes));
	const season = series.seasons.find((item) => item.seasonNumber === target.seasonNumber);
	return summarize(`${series.title} ${seasonLabel(target.seasonNumber)}`, season?.episodes ?? []);
}
