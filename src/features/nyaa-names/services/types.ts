/** "Nome no Nyaa": another name a library series has in the releases, tied to its Sonarr series. */
export interface NyaaName {
	id: number;
	name: string;
	tvdbId: number;
	/** Name of the series in Sonarr when it was saved. */
	seriesTitle: string;
}

/** Body of `POST /adm/nyaa-names` */
export type NyaaNameInput = Omit<NyaaName, 'id'>;

/** `GET /adm/nyaa-names/preview`: the stored releases that have the name. */
export interface NyaaNamePreview {
	total: number;
	/** Up to 10 original titles, newest first. */
	examples: string[];
}
