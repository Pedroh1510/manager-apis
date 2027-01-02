import { expect, test, type Page } from '@playwright/test';

const REASON = 'AnimesFHD recusou o download (HTTP 403, DIRECT_ACCESS)';
const LINK = { entryId: 'afhd:1571779894047989', name: 'Shinigami Bocchan to Kuro Maid (Dublado)' };
/** 14:55 of a day long past the test, so the notice also has the day. */
const BLOCK = { reason: 'refused', until: '2099-01-02T17:55:00Z', blocksSearch: false };
const NOTICE = /AnimesFHD recusou; tente depois de \d\d:\d\d de 0\d\/01/;
const FREE = { fenixflix: null, animesfhd: null };
const SUBTITLED = 'Shinigami Bocchan to Kuro Maid';

const episode = (season: number, episodeNumber: number, hasFile = false) => ({
	id: season * 100 + episodeNumber, episodeNumber, title: `Episódio ${episodeNumber}`, airDateUtc: '2023-07-01T12:00:00Z', state: hasFile ? 'downloaded' : 'missing',
	monitored: true, file: hasFile ? { id: episodeNumber, size: 117440512 } : null
});
const season = (seasonNumber: number, episodes: ReturnType<typeof episode>[]) => ({ seasonNumber, monitored: true, episodeFileCount: 0, episodeCount: episodes.length, episodes });
const SERIES = {
	id: 7, tvdbId: null, imdbId: null as string | null, title: 'The Duke of Death and His Maid', alternateTitles: [], year: 2021, status: 'ended', network: 'Tokyo MX', overview: '', sizeOnDisk: 0,
	episodeFileCount: 1, episodeCount: 6,
	seasons: [season(2, [episode(2, 1), episode(2, 2), episode(2, 3, true)]), season(1, [episode(1, 1), episode(1, 2), episode(1, 3)])]
};
const PREVIEW = {
	...LINK, isDubbed: true,
	matches: SERIES.seasons.toReversed().flatMap(({ seasonNumber, episodes }) => episodes.map(({ id, episodeNumber, title }) => ({ siteTitle: title, episode: { id, seasonNumber, episodeNumber, title } })))
		.map((match, index) => ({ number: index + 1, ...match }))
};

/** The server of the fixture: the site refuses the first episode asked, and the queue stops there. */
async function openSeries(page: Page, { isLinked = true, theme = 'light', imdbId = null as string | null } = {}) {
	const asked: unknown[] = [];
	const unexpected: string[] = [];
	const source = imdbId ? 'fenixflix' : 'animesfhd';
	let link: typeof LINK | null = isLinked ? LINK : null;
	let downloads: unknown = { episodes: [], stopped: null, blocked: FREE };
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	// The browser never talks to the site: only the server does.
	await page.route(/animesfhd\.(org|net)|fenixhub|wallpaper4k|hmr-cdn/, (route) => {
		unexpected.push(route.request().url());
		return route.abort();
	});
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		const method = route.request().method();
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false, animesfhd: true } });
		if (pathname === '/api/sonarr/series/7') return route.fulfill({ json: { ...SERIES, imdbId } });
		if (pathname === '/api/sonarr/series/7/queue') return route.fulfill({ json: [] });
		if (pathname === '/api/language-mode/series/7') return route.fulfill({ json: { mode: 'dubbed', warning: null, canRetry: false } });
		if (pathname === '/api/episode-subtitles/series/7') return route.fulfill({ json: { episodes: [], summary: { withPortuguese: 0, total: 0, nothingToTranslate: null }, warnings: [] } });
		if (pathname === '/api/animesfhd/search') return route.fulfill({ json: [{ id: LINK.entryId, name: LINK.name, year: '2021', isDubbed: true }, { id: 'afhd:20', name: SUBTITLED, year: '2021', isDubbed: false }] });
		if (pathname === '/api/animesfhd/series/7/preview') return route.fulfill({ json: PREVIEW });
		if (pathname === '/api/animesfhd/series/7/link') {
			if (method === 'PUT') link = LINK;
			if (method === 'DELETE') link = null;
			return method === 'DELETE' ? route.fulfill({ status: 204 }) : route.fulfill({ json: { link } });
		}
		if (pathname !== '/api/animesfhd/series/7/downloads') return route.fulfill({ json: {} });
		if (method !== 'POST') return route.fulfill({ json: downloads });
		const body = route.request().postDataJSON() as { episodeId?: number };
		asked.push(body);
		const episodeId = body.episodeId ?? 101;
		downloads = { episodes: [{ episodeId, state: 'refused', progress: null, message: REASON, source }], stopped: { reason: REASON, remaining: body.episodeId ? 0 : 4 }, blocked: { ...FREE, [source]: BLOCK } };
		return route.fulfill({ status: 202, json: { queued: body.episodeId ? 1 : 5 } });
	});
	await page.goto('/sonarr/7');
	await expect(section(page)).toBeVisible();
	return { asked, unexpected };
}

const section = (page: Page) => page.getByRole('region', { name: 'Fonte dublada' });
const row = (page: Page, code: string) => page.getByRole('row', { name: new RegExp(code) });

test('links a series after the preview, and removes the link', async ({ page }) => {
	const { unexpected } = await openSeries(page, { isLinked: false });
	await expect(page.getByRole('button', { name: 'Baixar dublado S02E01' })).toHaveCount(0);
	await section(page).getByRole('button', { name: 'Buscar no AnimesFHD' }).click();
	await page.getByRole('button', { name: `Ver prévia de ${LINK.name}` }).click();
	await expect(section(page).getByText('4 → S02E01: Episódio 1')).toBeVisible();
	await page.getByRole('button', { name: 'Salvar ligação' }).click();
	await expect(page.getByRole('button', { name: 'Baixar dublado S02E01' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Baixar dublado S02E03' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Remover ligação' }).click();
	await page.getByRole('dialog', { name: 'Remover ligação' }).getByRole('button', { name: 'Remover' }).click();
	await expect(page.getByLabel('Nome no AnimesFHD')).toBeVisible();
	expect(unexpected).toEqual([]);
});

test('a refused episode says so, and nothing can be asked until the pause ends', async ({ page }) => {
	const { asked, unexpected } = await openSeries(page);
	await page.getByRole('button', { name: 'Baixar dublado S02E01' }).click();
	await expect(row(page, 'S02E01')).toContainText('AnimesFHD recusou o download');
	await expect(section(page)).toContainText(NOTICE);
	for (const name of ['Tentar de novo S02E01', 'Baixar dublado S02E02', 'Baixar todos os faltantes']) await expect(page.getByRole('button', { name })).toBeDisabled();
	expect(asked).toEqual([{ episodeId: 201 }]);
	expect(unexpected).toEqual([]);
});

test('"all missing" stops at the first refusal and shows why', async ({ page }) => {
	const { asked } = await openSeries(page);
	await page.getByRole('button', { name: 'Baixar todos os faltantes' }).click();
	await expect(section(page)).toContainText(`${REASON}. A fila parou: 4 episódios não foram pedidos.`);
	expect(asked).toEqual([{ allMissing: true }]);
});

test('a series with an IMDb id downloads from FenixFlix without a link', async ({ page }) => {
	const { asked, unexpected } = await openSeries(page, { isLinked: false, imdbId: 'tt13971512' });
	await expect(section(page).getByRole('heading', { name: 'Série no AnimesFHD (reserva, opcional)' })).toBeVisible();
	await page.screenshot({ animations: 'disabled', path: 'test-results/visual/dubbed-source-light.png', fullPage: true });
	await page.getByRole('button', { name: 'Baixar dublado S02E01' }).click();
	await expect(row(page, 'S02E01')).toContainText('FenixFlix recusou o download');
	await expect(section(page)).toContainText(/FenixFlix recusou; tente depois de/);
	expect(asked).toEqual([{ episodeId: 201 }]);
	expect(unexpected).toEqual([]);
});

for (const theme of ['light', 'dark']) {
	test(`animesfhd look (${theme})`, async ({ page }) => {
		await openSeries(page, { isLinked: false, theme });
		await page.getByRole('button', { name: 'Buscar no AnimesFHD' }).click();
		await page.getByRole('button', { name: `Ver prévia de ${LINK.name}` }).click();
		await expect(section(page).getByText('4 → S02E01: Episódio 1')).toBeVisible();
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/animesfhd-link-${theme}.png`, fullPage: true });
		await page.getByRole('button', { name: 'Salvar ligação' }).click();
		await page.getByRole('button', { name: 'Baixar dublado S02E01' }).click();
		await expect(row(page, 'S02E01')).toContainText('AnimesFHD recusou o download');
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/animesfhd-refused-${theme}.png`, fullPage: true });
	});
}

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openSeries(page);
	await page.getByRole('button', { name: 'Baixar dublado S02E01' }).click();
	await expect(row(page, 'S02E01')).toContainText('AnimesFHD recusou o download');
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
