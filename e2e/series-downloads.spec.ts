import { expect, test, type Page } from '@playwright/test';

const episode = (id: number, episodeNumber: number, state: string) => ({
	id, episodeNumber, title: `Episódio ${episodeNumber}`, airDateUtc: '2026-12-01T12:00:00Z', state, monitored: true, file: null
});
const seriesWith = (firstState: string) => ({
	id: 1, title: 'Monster Eater', alternateTitles: [], year: 2026, status: 'continuing', network: 'TOKYO MX', overview: '', sizeOnDisk: 0,
	episodeFileCount: 0, episodeCount: 4,
	seasons: [{ seasonNumber: 1, monitored: true, episodeFileCount: 0, episodeCount: 4, episodes: [episode(11, 1, firstState), episode(12, 2, 'missing'), episode(13, 3, 'missing'), episode(14, 4, 'missing')] }]
});
const QUEUE = [
	{ episodeId: 11, state: 'downloading', progress: 62 },
	{ episodeId: 12, state: 'queued', progress: 0 },
	{ episodeId: 13, state: 'importing', progress: 100 }
];

/** `finishFirst` takes the first episode out of the queue, now with its file. */
async function openSeries(page: Page, theme = 'light') {
	let isFirstDone = false;
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false } });
		if (pathname === '/api/sonarr/series/1') return route.fulfill({ json: seriesWith(isFirstDone ? 'downloaded' : 'missing') });
		if (pathname === '/api/sonarr/series/1/queue') return route.fulfill({ json: isFirstDone ? QUEUE.slice(1) : QUEUE });
		if (pathname === '/api/language-mode/series/1') return route.fulfill({ json: { mode: 'subtitled', warning: null, canRetry: false } });
		return route.fulfill({ json: {} });
	});
	await page.goto('/sonarr/1');
	return { finishFirst: () => { isFirstDone = true; } };
}

async function expectDownloads(page: Page) {
	await expect(page.getByRole('row', { name: /S01E01/ })).toContainText('Baixando 62%');
	await expect(page.getByRole('row', { name: /S01E02/ })).toContainText('Na fila');
	await expect(page.getByRole('row', { name: /S01E03/ })).toContainText('Importando');
	await expect(page.getByRole('row', { name: /S01E04/ })).toContainText('Faltando');
	await expect(page.getByText('3 baixando')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Buscar S01E01' })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Busca interativa S01E01' })).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Buscar S01E04' })).toBeEnabled();
}

test('shows what is downloading, also after a reload', async ({ page }) => {
	await openSeries(page);
	await expectDownloads(page);
	await page.reload();
	await expectDownloads(page);
});

test('updates by itself when a download finishes', async ({ page }) => {
	await page.clock.install();
	const { finishFirst } = await openSeries(page);
	await expectDownloads(page);
	finishFirst();
	await page.clock.runFor(15_000);
	await expect(page.getByRole('row', { name: /S01E01/ })).toContainText('Baixado');
	await expect(page.getByText('2 baixando')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Buscar S01E01' })).toBeEnabled();
});

for (const theme of ['light', 'dark']) {
	test(`shows the downloads (${theme})`, async ({ page }) => {
		await openSeries(page, theme);
		await expectDownloads(page);
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/series-downloads-${theme}.png`, fullPage: true });
	});
}

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openSeries(page);
	await expectDownloads(page);
	// The sidebar keeps the document from scrolling, so <main> is what would overflow.
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
