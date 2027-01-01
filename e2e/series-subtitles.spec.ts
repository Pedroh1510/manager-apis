import { expect, test, type Page } from '@playwright/test';

const episode = (episodeNumber: number, hasFile = true) => ({
	id: 10 + episodeNumber, episodeNumber, title: `Episódio ${episodeNumber}`, airDateUtc: '2026-12-01T12:00:00Z', state: hasFile ? 'downloaded' : 'missing',
	monitored: true, file: hasFile ? { id: episodeNumber, size: 734003200 } : null
});
const SERIES = {
	id: 1, title: 'Monster Eater', alternateTitles: [], year: 2026, status: 'continuing', network: 'TOKYO MX', overview: '', sizeOnDisk: 0,
	episodeFileCount: 6, episodeCount: 7,
	seasons: [{ seasonNumber: 1, monitored: true, episodeFileCount: 6, episodeCount: 7, episodes: [1, 2, 3, 4, 5, 6].map((number) => episode(number)).concat(episode(7, false)) }]
};
const subtitles = (episodeId: number, pt: string, en: string, others: string[] = [], canTranslate = false) => ({ episodeId, pt, en, others, canTranslate });
const SUBTITLES = {
	episodes: [
		subtitles(11, 'embedded', 'embedded', ['es', 'fr']),
		subtitles(12, 'external', 'embedded'),
		subtitles(13, 'translating', 'external'),
		subtitles(14, 'failed', 'external', [], true),
		subtitles(15, 'none', 'embedded', [], true),
		subtitles(16, 'none', 'none', ['zh'])
	],
	summary: { withPortuguese: 2, total: 6, nothingToTranslate: 1 },
	warnings: [] as string[]
};

async function openSeries(page: Page, { answer = SUBTITLES, translateStatus = 202, theme = 'light' } = {}) {
	const translated: string[] = [];
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: true } });
		if (pathname === '/api/sonarr/series/1') return route.fulfill({ json: SERIES });
		if (pathname === '/api/sonarr/series/1/queue' || pathname === '/api/translations/series') return route.fulfill({ json: [] });
		if (pathname === '/api/language-mode/series/1') return route.fulfill({ json: { mode: 'translated', warning: null, canRetry: false } });
		if (pathname === '/api/episode-subtitles/series/1') return route.fulfill({ json: answer });
		if (!pathname.endsWith('/translate')) return route.fulfill({ json: {} });
		translated.push(pathname);
		return translateStatus === 202 ? route.fulfill({ status: 202 }) : route.fulfill({ status: translateStatus, json: { error: 'Lingarr fora do ar' } });
	});
	await page.goto('/sonarr/1');
	return translated;
}

const row = (page: Page, number: number) => page.getByRole('row', { name: new RegExp(`S01E0${number}`) });

test('shows the subtitles of each episode with a file, and the summary', async ({ page }) => {
	await openSeries(page);
	await expect(page.getByText('pt-BR em 2/6 episódios · 1 sem legenda para traduzir')).toBeVisible();
	const states = ['Embutida', 'Externa', 'Traduzindo', 'Falhou', 'Nenhuma', 'Nenhuma'];
	for (const [index, state] of states.entries()) await expect(row(page, index + 1)).toContainText(`pt-BR: ${state}`);
	await expect(row(page, 7)).not.toContainText('pt-BR');
	await expect(page.getByText('+2 outras')).toHaveAttribute('title', 'espanhol, francês');
});

test('offers to translate only the right episodes, and the line becomes queued', async ({ page }) => {
	const translated = await openSeries(page);
	await expect(page.getByRole('button', { name: /^Traduzir S01/ })).toHaveCount(2);
	await expect(page.getByRole('button', { name: 'Traduzir S01E04' })).toBeVisible();
	await page.getByRole('button', { name: 'Traduzir S01E05' }).click();
	await expect(row(page, 5)).toContainText('pt-BR: Na fila');
	await expect(page.getByRole('button', { name: 'Traduzir S01E05' })).toHaveCount(0);
	expect(translated).toEqual(['/api/episode-subtitles/series/1/episodes/15/translate']);
});

test('shows a refused request on the line', async ({ page }) => {
	await openSeries(page, { translateStatus: 502 });
	await page.getByRole('button', { name: 'Traduzir S01E05' }).click();
	await expect(row(page, 5)).toContainText('Lingarr fora do ar');
	await expect(row(page, 5)).toContainText('pt-BR: Nenhuma');
});

test('with lingarr down keeps what is on disk and warns', async ({ page }) => {
	const episodes = SUBTITLES.episodes.map((item) => ({ ...item, canTranslate: false }));
	await openSeries(page, { answer: { ...SUBTITLES, episodes, warnings: ['Lingarr indisponível'] } });
	await expect(page.getByText('Lingarr indisponível')).toBeVisible();
	await expect(row(page, 2)).toContainText('pt-BR: Externa');
	await expect(page.getByRole('button', { name: /^Traduzir S01/ })).toHaveCount(0);
});

for (const theme of ['light', 'dark']) {
	test(`subtitles look (${theme})`, async ({ page }) => {
		await openSeries(page, { theme });
		await expect(row(page, 1)).toContainText('pt-BR');
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/series-subtitles-${theme}.png`, fullPage: true });
	});
}

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openSeries(page);
	await expect(row(page, 1)).toContainText('pt-BR');
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
