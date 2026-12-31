import { describe, expect, it } from 'vitest';
import { posterThumbnail } from './posterThumbnail';

describe('posterThumbnail', () => {
	it('points a TheTVDB poster to its _t miniature', () => {
		expect(posterThumbnail('https://artworks.thetvdb.com/banners/v4/series/371980/posters/611b.jpg')).toBe('https://artworks.thetvdb.com/banners/v4/series/371980/posters/611b_t.jpg');
	});

	it('has none for other hosts, other formats, a miniature or no poster', () => {
		for (const url of ['https://image.tmdb.org/p/1.jpg', 'https://artworks.thetvdb.com/p.png', 'https://artworks.thetvdb.com/p_t.jpg', 'https://evil.com/artworks.thetvdb.com/p.jpg', null]) {
			expect(posterThumbnail(url), String(url)).toBeNull();
		}
	});
});
