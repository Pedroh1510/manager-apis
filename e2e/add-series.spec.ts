import { expect, test, type Page } from '@playwright/test';
import type { AddedSeries, AddOptions, AddSeriesInput } from '../src/features/sonarr/services/types';

const POSTERS = 'https://artworks.thetvdb.com/banners';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const series = (tvdbId: number, title: string, year: number, status: string, isAnimation: boolean) => ({
	tvdbId, title, year, status, isAnimation, network: 'Fuji TV', overview: `Sinopse de ${title}.`, genres: [], remotePoster: `${POSTERS}/${tvdbId}.jpg`, seriesId: null
});

const RESULTS = [
	series(1, 'One Piece', 1999, 'continuing', true),
	series(2, 'The One Piece', 2027, 'upcoming', true),
	series(3, 'ONE PIECE (2023)', 2023, 'continuing', false),
	series(4, 'One Piece: Fan Letter', 2024, 'ended', true)
];

const ADD_OPTIONS: AddOptions = {
	languageProfiles: [
		{ id: 1, resolution: 'any', languageMode: 'subtitled' },
		{ id: 6, resolution: 'hd', languageMode: 'subtitled' },
		{ id: 35, resolution: 'hd', languageMode: 'translated' }
	],
	rootFolders: [{ path: '/tv', freeSpace: 1 }, { path: '/anime', freeSpace: 1 }]
};
const NOT_SYNCED = 'One Piece ainda não foi sincronizada no Lingarr';

/** The miniature of series 1 is missing on TheTVDB, so its card needs the full poster. */
async function openAddSeries(page: Page, path = '/sonarr/adicionar', theme = 'light') {
	const posters: string[] = [];
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await page.route(`${POSTERS}/**`, (route) => {
		const file = route.request().url().slice(POSTERS.length + 1);
		posters.push(file);
		return file === '1_t.jpg' ? route.fulfill({ status: 404 }) : route.fulfill({ contentType: 'image/png', body: PIXEL });
	});
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false } });
		return route.fulfill({ json: pathname === '/api/sonarr/lookup' ? RESULTS : {} });
	});
	await page.goto(path);
	return posters;
}

const cards = (page: Page) => page.getByRole('button', { name: /^Adicionar / });

test('keeps the search and the filters after a reload', async ({ page }) => {
	await openAddSeries(page);
	await page.getByRole('textbox', { name: 'Buscar série' }).fill('one piece');
	await page.getByRole('button', { name: 'Buscar', exact: true }).click();
	await expect(cards(page)).toHaveCount(4);

	await page.getByRole('button', { name: 'Animação/anime' }).click();
	await expect(cards(page)).toHaveCount(3);
	await page.getByRole('textbox', { name: 'Ano de' }).fill('2000');
	await page.getByRole('textbox', { name: 'Ano até' }).fill('2026');
	await expect(cards(page)).toHaveCount(1);
	await page.getByRole('button', { name: 'Terminada' }).click();
	await expect(page).toHaveURL('/sonarr/adicionar?q=one+piece&animacao=1&de=2000&ate=2026&status=ended');

	await page.reload();
	await expect(cards(page)).toHaveCount(1);
	await expect(page.getByRole('button', { name: 'Adicionar One Piece: Fan Letter' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Terminada' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: 'Animação/anime' })).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('textbox', { name: 'Ano de' })).toHaveValue('2000');
	await expect(page.getByRole('textbox', { name: 'Ano até' })).toHaveValue('2026');
});

test('loads miniatures, and the full poster only where the miniature fails', async ({ page }) => {
	const posters = await openAddSeries(page, '/sonarr/adicionar?q=one%20piece');
	await expect(page.getByRole('img', { name: 'Pôster de One Piece', exact: true })).toHaveAttribute('src', `${POSTERS}/1.jpg`);
	await expect(page.getByRole('img', { name: 'Pôster de The One Piece' })).toHaveAttribute('src', `${POSTERS}/2_t.jpg`);
	await expect.poll(() => [...new Set(posters)].sort()).toEqual(['1.jpg', '1_t.jpg', '2_t.jpg', '3_t.jpg', '4_t.jpg']);
});

/** Answers the add like the server: the translated mode warns, since Lingarr does not know a series this new, and keeps trying. */
async function mockAdd(page: Page) {
	const sent: AddSeriesInput[] = [];
	await page.route('**/api/sonarr/add-options', (route) => route.fulfill({ json: ADD_OPTIONS }));
	await page.route('**/api/sonarr/series', (route) => {
		if (route.request().method() !== 'POST') return route.fallback();
		const input = route.request().postDataJSON() as AddSeriesInput;
		sent.push(input);
		const isTranslated = input.languageMode === 'translated';
		const added: AddedSeries = { id: 7, warning: isTranslated ? NOT_SYNCED : null, willRetry: isTranslated };
		return route.fulfill({ status: 201, json: added });
	});
	return sent;
}

const field = (page: Page, name: string) => page.getByRole('dialog').getByLabel(name);
const openForm = (page: Page, title: string) => page.getByRole('button', { name: `Adicionar ${title}`, exact: true }).click();

test('adds by resolution and language mode, and remembers both', async ({ page }) => {
	await openAddSeries(page, '/sonarr/adicionar?q=one%20piece');
	const sent = await mockAdd(page);
	await openForm(page, 'One Piece');
	await expect(field(page, 'Resolução')).toHaveValue('any');
	await expect(field(page, 'Modo de idioma')).toHaveValue('subtitled');
	await expect(field(page, 'Tipo')).toHaveValue('anime');
	await expect(page.getByText('Quality profile')).toBeHidden();

	await field(page, 'Resolução').selectOption('HD 720p/1080p');
	await field(page, 'Modo de idioma').selectOption('Legenda EN + tradução');
	await page.screenshot({ animations: 'disabled', path: 'test-results/visual/add-series-form.png' });
	await page.getByRole('dialog').getByRole('button', { name: 'Adicionar' }).click();
	await expect(page.getByRole('alert')).toContainText(`Tradução ainda não marcada: ${NOT_SYNCED}. O servidor vai tentar de novo sozinho.`);
	await expect(page.getByRole('link', { name: 'Na biblioteca' })).toHaveAttribute('href', '/sonarr/7');
	expect(sent).toEqual([{
		tvdbId: 1, resolution: 'hd', languageMode: 'translated', rootFolderPath: '/tv', seriesType: 'anime', monitor: 'all', searchForMissingEpisodes: true
	}]);

	await page.reload();
	await openForm(page, 'ONE PIECE (2023)');
	await expect(field(page, 'Resolução')).toHaveValue('hd');
	await expect(field(page, 'Modo de idioma')).toHaveValue('translated');
	await expect(field(page, 'Tipo')).toHaveValue('standard');
});

test('converts the quality profile remembered by the old form', async ({ page }) => {
	const old = { qualityProfileId: 6, rootFolderPath: '/anime', monitor: 'future', searchForMissingEpisodes: false };
	await page.addInitScript((value) => localStorage.setItem('sonarr.addSeries.prefs', value), JSON.stringify(old));
	await openAddSeries(page, '/sonarr/adicionar?q=one%20piece');
	await mockAdd(page);
	await openForm(page, 'One Piece');
	await expect(field(page, 'Resolução')).toHaveValue('hd');
	await expect(field(page, 'Modo de idioma')).toHaveValue('subtitled');
	await expect(field(page, 'Pasta raiz')).toHaveValue('/anime');
});

for (const theme of ['light', 'dark']) {
	test(`shows the filters (${theme})`, async ({ page }) => {
		await openAddSeries(page, '/sonarr/adicionar?q=one%20piece&animacao=1', theme);
		await expect(cards(page)).toHaveCount(3);
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/add-series-${theme}.png`, fullPage: true });
	});
}

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openAddSeries(page, '/sonarr/adicionar?q=one%20piece');
	await expect(cards(page)).toHaveCount(4);
	await page.screenshot({ animations: 'disabled', path: 'test-results/visual/add-series-tablet.png', fullPage: true });
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
