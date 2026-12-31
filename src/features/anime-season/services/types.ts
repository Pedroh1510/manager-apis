// Mirrors server/anime/animeSeasonTypes.ts (door 3 of anime-season-anilist).

export type SeasonName = 'winter' | 'spring' | 'summer' | 'fall';
export type AnimeType = 'tv' | 'movie' | 'ova' | 'special' | 'ona';
export type Weekday = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
export type AiringStatus = 'airing' | 'notYetAired' | 'finished';

/** Only the parts AniList knows; `day` is null whenever `month` is. */
export interface PartialDate {
	year: number;
	month: number | null;
	day: number | null;
}

export interface AnimeSeasonItem {
	id: number;
	url: string;
	imageUrl: string | null;
	title: string;
	titleEnglish: string | null;
	synopsis: string | null;
	type: string | null;
	episodes: number | null;
	score: number | null;
	scoredBy: number | null;
	members: number | null;
	status: AiringStatus | null;
	/** Only when the full date is known; `startDate` keeps the partial ones. */
	airedFrom: string | null;
	startDate: PartialDate | null;
	/** JST, Japan's broadcast zone. */
	broadcast: { day: Weekday; time: string } | null;
	studios: string[];
	genres: string[];
	isAdult: boolean;
}

export interface AnimeSeasonList {
	items: AnimeSeasonItem[];
	/** The upcoming list hit the server's page cap. */
	truncated: boolean;
}

/** Mirrors server/anime/sonarrSituation.ts; "Situação no Sonarr" in GLOSSARY.md. */
export type SonarrSituation =
	| { kind: 'inSonarr' | 'seasonUnmonitored' | 'seasonUnlisted'; seriesId: number; seasonNumber: number }
	/** Matched by title only, so the season is unknown. */
	| { kind: 'probable'; seriesId: number };

/** By AniList id; a missing id is outside Sonarr. */
export type SituationsById = Partial<Record<number, SonarrSituation>>;
