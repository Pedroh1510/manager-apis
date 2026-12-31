const TVDB_POSTER = /^(https:\/\/artworks\.thetvdb\.com\/.+)(?<!_t)\.jpg$/;

/**
 * TheTVDB serves a small `_t` copy next to each poster; null when the poster has no such copy.
 * @example posterThumbnail('https://artworks.thetvdb.com/p.jpg') // 'https://artworks.thetvdb.com/p_t.jpg'
 */
export function posterThumbnail(posterUrl: string | null): string | null {
	const match = posterUrl?.match(TVDB_POSTER);
	return match ? `${match[1]}_t.jpg` : null;
}
