import { expect, test, type Page } from '@playwright/test';
import { mockApis } from './apiMocks';

const REASON = 'FenixFlix recusou o download (HTTP 403)';
const DUKE = { seriesId: 7, seriesTitle: 'The Duke of Death and His Maid' };
const WIRE = { seriesId: 8, seriesTitle: 'Uma série de nome bem comprido, que ocupa mais de uma linha na tabela da fila' };
const item = (series: typeof DUKE, episodeId: number, state: string, extra: object = {}) => ({
	...series, episodeId, episode: { seasonNumber: 2, episodeNumber: episodeId % 100, title: `Episódio ${episodeId % 100}` }, state, progress: null, message: null, source: 'fenixflix', ...extra
});
const source = (name: string, used: number, extra: object = {}) => ({ source: name, state: 'normal', until: null, reason: null, daily: { used, limit: 50 }, ...extra });
const RUNNING = {
	sources: [source('fenixflix', 12), source('animesfhd', 1)], stoppedSeries: [],
	items: [item(DUKE, 201, 'failed', { message: 'vídeo menor que o mínimo de 20 MB' }), item(DUKE, 202, 'downloading', { progress: 42 }), item(DUKE, 203, 'queued'), item(WIRE, 301, 'unavailable', { message: 'o FenixFlix não tem este episódio dublado e a série não está ligada ao AnimesFHD' }), item(WIRE, 309, 'queued', { source: 'animesfhd' })]
};
const PAUSED = {
	sources: [source('fenixflix', 13, { state: 'paused', until: '2099-01-02T17:55:00Z', reason: 'o site recusou um vídeo' }), source('animesfhd', 1)],
	items: [item(DUKE, 202, 'refused', { message: REASON })], stoppedSeries: [{ ...DUKE, reason: REASON, remaining: 1 }, { ...WIRE, reason: REASON, remaining: 4 }]
};

/** `server.overview` is what the next read answers. */
async function openQueue(page: Page, overview: object, { isOn = true, theme = 'light' } = {}) {
	const server = { overview, cancelled: [] as string[], unexpected: [] as string[] };
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await mockApis(page);
	// The browser never talks to the site: only the server does.
	await page.route(/animesfhd\.(org|net)|fenixhub|wallpaper4k|hmr-cdn/, (route) => {
		server.unexpected.push(route.request().url());
		return route.abort();
	});
	await page.route('**/api/config', (route) => route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false, animesfhd: isOn } }));
	await page.route('**/api/animesfhd/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (route.request().method() === 'GET' && pathname === '/api/animesfhd/downloads') return route.fulfill({ json: server.overview });
		if (route.request().method() !== 'DELETE') return route.fallback();
		server.cancelled.push(pathname);
		server.overview = { ...RUNNING, items: RUNNING.items.filter(({ seriesId, state }) => seriesId !== DUKE.seriesId || state === 'failed') };
		return route.fulfill({ status: 204 });
	});
	await page.goto('/filas?api=animesfhd');
	return server;
}

const row = (page: Page, code: string) => page.getByRole('row', { name: new RegExp(code) });

test('follows the queue by itself and cancels a series', async ({ page }) => {
	const server = await openQueue(page, RUNNING);
	await expect(page.getByText('12 de 50 vídeos hoje')).toBeVisible();
	await expect(row(page, 'S02E02')).toContainText('Baixando 42%');
	server.overview = { ...RUNNING, items: RUNNING.items.map((entry) => (entry.state === 'downloading' ? { ...entry, progress: 77 } : entry)) };
	await expect(row(page, 'S02E02')).toContainText('Baixando 77%');

	await page.getByRole('button', { name: `Cancelar série ${DUKE.seriesTitle}` }).click();
	await expect(row(page, 'S02E02')).toHaveCount(0);
	await expect(page.getByRole('link', { name: WIRE.seriesTitle }).first()).toHaveAttribute('href', '/sonarr/8');
	expect(server.cancelled).toEqual(['/api/animesfhd/series/7/downloads']);
	expect(server.unexpected).toEqual([]);
});

test('has no tab with the integration off', async ({ page }) => {
	await openQueue(page, RUNNING, { isOn: false });
	await expect(page.getByTestId('queue-card-connector-mangeek')).toBeVisible();
	await expect(page.getByRole('tab', { name: 'Dublados' })).toHaveCount(0);
});

for (const theme of ['light', 'dark']) {
	test(`animesfhd queue look (${theme})`, async ({ page }) => {
		const server = await openQueue(page, RUNNING, { theme });
		await expect(row(page, 'S02E02')).toBeVisible();
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/animesfhd-queue-${theme}.png` });
		server.overview = PAUSED;
		await expect(page.getByText(/^Pausado até \d\d:\d\d de 0\d\/01$/)).toBeVisible();
		await expect(page.getByRole('list', { name: 'Séries paradas' })).toContainText('4 episódios não foram pedidos');
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/animesfhd-queue-paused-${theme}.png` });
	});
}

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openQueue(page, PAUSED);
	await expect(row(page, 'S02E02')).toContainText(REASON);
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
