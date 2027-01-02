import { expect, test, type Page } from '@playwright/test';
import { KEPT, PENDENCY_REPORT } from '../src/features/pendencies/test/fixtures';

const episode = (episodeNumber: number, state: 'downloaded' | 'missing' | 'unaired') => ({
	id: 10 + episodeNumber, episodeNumber, title: `Episódio ${episodeNumber}`, airDateUtc: '2026-12-01T12:00:00Z', state,
	monitored: true, file: state === 'downloaded' ? { id: episodeNumber, size: 734003200 } : null
});
const SERIES = {
	id: 1, title: 'The Great Sage Ryddel', alternateTitles: [], year: 2026, status: 'continuing', network: 'TOKYO MX', overview: '', sizeOnDisk: 0, episodeFileCount: 2, episodeCount: 3,
	seasons: [{ seasonNumber: 1, monitored: true, episodeFileCount: 2, episodeCount: 3, episodes: [episode(1, 'downloaded'), episode(2, 'downloaded'), episode(3, 'missing'), episode(4, 'unaired')] }]
};
const SUBTITLES = {
	episodes: [{ episodeId: 11, pt: 'embedded', en: 'none', others: [], canTranslate: false }, { episodeId: 12, pt: 'none', en: 'none', others: [], canTranslate: false }],
	summary: { withPortuguese: 1, total: 2, nothingToTranslate: null }, warnings: []
};
const MISSING = {
	page: 1, pageSize: 20, totalRecords: 1,
	records: [{ episodeId: 13, seriesId: 1, seriesTitle: SERIES.title, seasonNumber: 1, episodeNumber: 3, title: 'Episódio 3', airDateUtc: '2026-12-01T12:00:00Z', lastSearchTime: null, isWithoutRelease: false }]
};
const release = (guid: string, title: string, rejections: string[]) => ({
	guid, indexerId: 3, title, indexer: 'Nyaa (interativo)', quality: 'WEBDL-1080p', size: 1503238553, seeders: 12, leechers: 1, ageHours: 48, approved: rejections.length === 0, rejections
});
const SCORE = 'Custom Formats Arquivo EN, Legenda EN have score -10000 below Series profile minimum 0';
const RELEASES = [
	release('pt', '[WF] Ryddel S01E03 [Legenda PT-BR]', []),
	release('en', '[ToonsHub] Daikenja Riddle no Jikan Gyakkou S01E03 1080p AMZN WEB-DL [Legenda EN]', [SCORE]),
	release('en-other', '[ToonsHub] Daikenja Riddle no Jikan Gyakkou S01E01 1080p AMZN WEB-DL [Legenda EN]', [SCORE, "Episode wasn't requested: 1x1"])
];

async function open(page: Page, path: string, theme = 'light') {
	const grabs: unknown[] = [];
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (route.request().method() === 'POST') {
			grabs.push(route.request().postDataJSON());
			return route.fulfill({ status: 204 });
		}
		const answers: Record<string, unknown> = {
			'/api/config': { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: true },
			'/api/sonarr/series/1': SERIES,
			'/api/sonarr/series/1/queue': [],
			'/api/translations/series': [],
			'/api/language-mode/series/1': { mode: 'subtitled', warning: null, canRetry: false },
			'/api/episode-subtitles/series/1': SUBTITLES,
			'/api/sonarr/missing': MISSING,
			'/api/sonarr/releases': RELEASES,
			'/api/pendencies': PENDENCY_REPORT
		};
		return route.fulfill({ json: answers[pathname] ?? {} });
	});
	await page.goto(path);
	return grabs;
}

const buttonOf = (page: Page, subject: string) => page.getByRole('button', { name: `Baixar com Legenda EN + tradução ${subject}` });

async function chooseEnglish(page: Page) {
	await expect(page.getByTestId(/^release-/)).toHaveCount(1);
	await page.getByTestId('release-en').getByRole('button', { name: 'Baixar' }).click();
	await page.getByRole('dialog', { name: 'Baixar mesmo assim?' }).getByRole('button', { name: 'Confirmar' }).click();
	await expect(page.getByText('Enviado para download. A tradução é pedida depois da importação')).toBeVisible();
}

test('offers it for a missing episode and for a file without pt, and sends the refused release', async ({ page }) => {
	const grabs = await open(page, '/sonarr/1');
	await expect(buttonOf(page, 'S01E02')).toBeVisible();
	await expect(buttonOf(page, 'S01E03')).toBeVisible();
	await expect(page.getByRole('button', { name: /^Baixar com Legenda EN/ })).toHaveCount(2);
	await buttonOf(page, 'S01E03').click();
	await chooseEnglish(page);
	expect(grabs).toEqual([{ guid: 'en', indexerId: 3, translate: { seriesId: 1, episodeId: 13 } }]);
});

test('works from the missing page', async ({ page }) => {
	const grabs = await open(page, '/sonarr/faltantes');
	await buttonOf(page, `${SERIES.title} S01E03`).click();
	await chooseEnglish(page);
	expect(grabs).toEqual([{ guid: 'en', indexerId: 3, translate: { seriesId: 1, episodeId: 13 } }]);
});

test('a pendency without English leads to the same search', async ({ page }) => {
	const grabs = await open(page, '/pendencias');
	await page.getByRole('button', { name: `Escolher outro lançamento: ${KEPT.title}` }).click();
	await expect(page.getByRole('dialog', { name: `Releases com Legenda EN — ${KEPT.title}` })).toBeVisible();
	await chooseEnglish(page);
	expect(grabs).toEqual([{ guid: 'en', indexerId: 3, translate: KEPT.releaseSearch }]);
});

for (const theme of ['light', 'dark']) {
	test(`translated episode look (${theme})`, async ({ page }) => {
		await open(page, '/sonarr/1', theme);
		await expect(buttonOf(page, 'S01E02')).toBeVisible();
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/translated-episode-${theme}.png`, fullPage: true });
		await buttonOf(page, 'S01E03').click();
		await expect(page.getByTestId('release-en')).toBeVisible();
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/translated-episode-search-${theme}.png` });
	});
}

for (const path of ['/sonarr/1', '/sonarr/faltantes', '/pendencias']) {
	test(`${path} fits a tablet without horizontal scroll`, async ({ page }) => {
		await page.setViewportSize({ width: 768, height: 1024 });
		await open(page, path);
		await expect(page.getByRole('button', { name: /^(Baixar com Legenda EN|Escolher outro)/ }).first()).toBeVisible();
		expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
	});
}
