import { serverHttp } from '../../../lib/http';

/** Which server integrations have their env set; a disabled one answers 503. */
export interface ServerConfig {
	qbittorrent: boolean;
	sonarr: boolean;
	/** SONARR_UPLOAD_DIR is set: the upload sections and shortcut show. */
	sonarrUpload: boolean;
	/** TDARR_URL is set: the Tdarr page and its /status section show. */
	tdarr: boolean;
	/** Always true on the server (ANILIST_URL has a default): the season page shows. */
	anilist: boolean;
	/** LINGARR_URL is set: series in the "Legenda EN + tradução" language mode get marked for translation. */
	lingarr: boolean;
	/** ANIMESFHD_DOWNLOAD_DIR is set: the "Fonte dublada" shows, FenixFlix included. Absent right after a deploy, from an older server. */
	animesfhd?: boolean;
}

export async function fetchServerConfig(): Promise<ServerConfig> {
	const { data } = await serverHttp.get<ServerConfig>('/config');
	return data;
}
