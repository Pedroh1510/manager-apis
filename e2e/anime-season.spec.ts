import { expect, test, type Page } from '@playwright/test';

// imageUrl null keeps the spec off the MAL CDN; the placeholder keeps the same 2:3 box.
const item = (id: number) => ({
	id, url: `https://myanimelist.net/anime/${id}`, imageUrl: null, title: `Anime de exemplo ${id}`, titleEnglish: `Sample anime ${id}`,
	synopsis: null, type: 'TV', episodes: 12, score: 7.5, scoredBy: 12000, members: 100000 - id, status: 'airing', airedFrom: null, startDate: null,
	broadcast: { day: 'saturday', time: '23:00' }, studios: ['MAPPA'], genres: ['Action', 'Fantasy'], isAdult: false
});

const SITUATIONS = {
	1: { kind: 'inSonarr', seriesId: 7, seasonNumber: 1 },
	2: { kind: 'probable', seriesId: 8 },
	3: { kind: 'seasonUnmonitored', seriesId: 9, seasonNumber: 2 },
	4: { kind: 'seasonUnlisted', seriesId: 9, seasonNumber: 3 }
};

/** Same-origin `/api` only; the season page needs nothing from the RSS or mangas APIs. */
async function mockSeason(page: Page) {
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: true, lingarr: false } });
		if (pathname.endsWith('/sonarr') && pathname.startsWith('/api/anime/')) return route.fulfill({ json: { situations: SITUATIONS } });
		if (pathname.startsWith('/api/anime/seasons/')) return route.fulfill({ json: { items: Array.from({ length: 12 }, (_, index) => item(index + 1)), truncated: false } });
		return route.fulfill({ json: {} });
	});
}

async function gridColumns(page: Page): Promise<number> {
	await mockSeason(page);
	await page.goto('/anime/temporadas');
	await expect(page.getByTestId('season-card').first()).toBeVisible();
	return page.getByTestId('season-grid').evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
}

test('grid has 2 columns on mobile and 6 on xl', async ({ page }) => {
	await page.setViewportSize({ width: 375, height: 800 });
	expect(await gridColumns(page)).toBe(2);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

	await page.setViewportSize({ width: 1440, height: 900 });
	expect(await gridColumns(page)).toBe(6);
});

const WIDE = { width: 460, height: 259 };
const PORTRAIT = { width: 230, height: 325 };
const COVER_HOST = 'https://covers.test';
const coverSvg = ({ width, height }: typeof WIDE) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/><circle cx="20" cy="20" r="15" fill="gold"/><circle cx="${width - 20}" cy="${height - 20}" r="15" fill="tomato"/></svg>`;

test('wide cover shows whole in the same 2:3 frame as a portrait one', async ({ page }) => {
	await mockSeason(page);
	await page.route(/\/api\/anime\/seasons\/\d+\/\w+\?/, (route) =>
		route.fulfill({ json: { items: [{ ...item(1), imageUrl: `${COVER_HOST}/wide.svg` }, { ...item(2), imageUrl: `${COVER_HOST}/portrait.svg` }], truncated: false } })
	);
	await page.route(`${COVER_HOST}/**`, (route) =>
		route.fulfill({ contentType: 'image/svg+xml', body: coverSvg(route.request().url().endsWith('wide.svg') ? WIDE : PORTRAIT) })
	);
	await page.goto('/anime/temporadas');

	const wide = page.getByRole('img', { name: 'Anime de exemplo 1' });
	const portrait = page.getByRole('img', { name: 'Anime de exemplo 2' });
	await expect(wide).toHaveCSS('object-fit', 'contain');
	await expect(portrait).toHaveCSS('object-fit', 'cover');
	const [wideBox, portraitBox] = [await wide.boundingBox(), await portrait.boundingBox()];
	expect(wideBox?.height).toBe(portraitBox?.height);
	expect(wideBox!.height / wideBox!.width).toBeCloseTo(1.5, 1);
	await page.screenshot({ path: 'test-results/visual/anime-season-covers.png' });
});

test('each sonarr situation fits its card', async ({ page }) => {
	await mockSeason(page);
	for (const [name, width] of [['desktop', 1440], ['tablet', 1024]] as const) {
		await page.setViewportSize({ width, height: 1000 });
		await page.goto('/anime/temporadas');
		await expect(page.getByText('Série no Sonarr · T2 não monitorada')).toBeVisible();
		const overflowing = await page.getByTestId('season-card').evaluateAll((cards) => cards.filter((card) => card.scrollWidth > card.clientWidth).length);
		expect(overflowing).toBe(0);
		await page.screenshot({ path: `test-results/visual/anime-season-sonarr-${name}.png` });
	}
	await page.getByRole('group', { name: 'Situação no Sonarr' }).getByRole('button', { name: 'No Sonarr', exact: true }).click();
	await expect(page).toHaveURL(/\?sonarr=no$/);
	await expect(page.getByTestId('season-card')).toHaveCount(1);
});
