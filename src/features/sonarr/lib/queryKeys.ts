/** Shared by the upload folder list and everything that changes the folder (upload, delete, import). */
export const UPLOADS_QUERY_KEY = ['sonarr', 'uploads'];

/** "Legendas do episódio" of a series; the language mode, a deletion and a finished download change them. */
export const seriesSubtitlesKey = (seriesId: number) => ['episode-subtitles', seriesId];

export const languageModeKey = (seriesId: number) => ['language-mode', seriesId];

/** "Situação no Sonarr" of the anime season screen; anything that monitors a season changes it. */
export const SEASON_SITUATIONS_QUERY_KEY = ['anime', 'sonarr'];
