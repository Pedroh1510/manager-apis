import { expect, test, type Page } from '@playwright/test';

const PAGE_SIZE = 20;

const episodesOf = (firstId: number, count: number, seriesTitle: string) =>
	Array.from({ length: count }, (_, index) => ({
		episodeId: firstId + index, seriesId: firstId, seriesTitle, seasonNumber: 1, episodeNumber: index + 1, title: `Episódio ${index + 1}`, airDateUtc: '2026-12-01T12:00:00Z'
	}));

const BLEACH = episodesOf(100, 30, 'Bleach');
const INAZUMA = episodesOf(200, 25, 'Inazuma Eleven');

/** Filters and pages like server/ does; returns the bodies of the searches sent. */
async function openMissing(page: Page, path = '/sonarr/faltantes', theme = 'light') {
	const searches: { pathname: string; body: unknown }[] = [];
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await page.route('**/api/**', (route) => {
		const { pathname, searchParams } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false } });
		if (route.request().method() === 'POST') {
			searches.push({ pathname, body: route.request().postDataJSON() });
			return route.fulfill({ status: 202 });
		}
		if (pathname !== '/api/sonarr/missing') return route.fulfill({ json: {} });
		const name = searchParams.get('nome');
		const current = Number(searchParams.get('page'));
		const matching = [...BLEACH, ...INAZUMA].filter(({ seriesTitle }) => !name || seriesTitle.toLowerCase().includes(name.toLowerCase()));
		return route.fulfill({
			json: {
				page: current, pageSize: PAGE_SIZE, totalRecords: matching.length, records: matching.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
				...(name && { filteredEpisodeIds: matching.map(({ episodeId }) => episodeId) })
			}
		});
	});
	await page.goto(path);
	return searches;
}

const nameField = (page: Page) => page.getByRole('searchbox', { name: 'Filtrar pelo nome da série' });

test('keeps the name filter and the page after a reload', async ({ page }) => {
	await openMissing(page, '/sonarr/faltantes?page=3');
	await expect(page.getByText('Página 3 de 3')).toBeVisible();
	await nameField(page).fill('INAZUMA');
	await expect(page.getByText('Página 1 de 2')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Bleach' })).toHaveCount(0);
	await page.getByRole('button', { name: 'Próxima' }).click();
	await expect(page.getByText('Página 2 de 2')).toBeVisible();
	await expect(page).toHaveURL('/sonarr/faltantes?nome=INAZUMA&page=2');

	await page.reload();
	await expect(page.getByText('Página 2 de 2')).toBeVisible();
	await expect(nameField(page)).toHaveValue('INAZUMA');
	await expect(page.getByRole('link', { name: 'Inazuma Eleven' })).toHaveCount(5);
});

test('search all with a filter sends only the filtered episodes', async ({ page }) => {
	const searches = await openMissing(page, '/sonarr/faltantes?nome=inazuma');
	await page.getByRole('button', { name: 'Buscar todos (25)' }).click();
	await expect(page.getByRole('dialog')).toContainText('Buscar 25 episódios faltantes?');
	await page.getByRole('button', { name: 'Confirmar' }).click();
	await expect(page.getByText('Busca enviada')).toBeVisible();
	expect(searches).toEqual([{ pathname: '/api/sonarr/episodes/search', body: { episodeIds: INAZUMA.map(({ episodeId }) => episodeId) } }]);
});

for (const theme of ['light', 'dark']) {
	test(`shows the filtered list (${theme})`, async ({ page }) => {
		await openMissing(page, '/sonarr/faltantes?nome=inazuma', theme);
		await expect(page.getByRole('button', { name: 'Buscar todos (25)' })).toBeVisible();
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/missing-${theme}.png`, fullPage: true });
	});
}

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openMissing(page, '/sonarr/faltantes?nome=inazuma');
	await expect(page.getByRole('button', { name: 'Buscar todos (25)' })).toBeVisible();
	await page.screenshot({ animations: 'disabled', path: 'test-results/visual/missing-tablet.png', fullPage: true });
	// The sidebar keeps the document from scrolling, so <main> is what would overflow.
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
