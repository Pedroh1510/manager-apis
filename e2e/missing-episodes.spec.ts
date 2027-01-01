import { expect, test, type Page } from '@playwright/test';

const PAGE_SIZE = 20;

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

const episodesOf = (firstId: number, count: number, seriesTitle: string) =>
	Array.from({ length: count }, (_, index) => ({
		episodeId: firstId + index, seriesId: firstId, seriesTitle, seasonNumber: 1, episodeNumber: index + 1, title: `Episódio ${index + 1}`, airDateUtc: '2026-12-01T12:00:00Z',
		// Every third one was never searched; the later the episode, the older its search.
		lastSearchTime: index % 3 === 2 ? null : daysAgo(index + 1), isWithoutRelease: index % 3 !== 2
	}));

const BLEACH = episodesOf(100, 30, 'Bleach');
const INAZUMA = episodesOf(200, 25, 'Inazuma Eleven');

const refused = (guid: string, rejections: string[]) => ({
	guid, indexerId: 3, title: guid, indexer: 'Nyaa', quality: 'SDTV', size: 1, seeders: 1, leechers: 0, ageHours: 1, approved: false, rejections
});
const RELEASES = [
	refused('a', ['Custom Formats Legenda EN have score 0 below Series profile minimum 1']),
	refused('b', ['Custom Formats Legenda EN have score 0 below Series profile minimum 1', 'SDTV is not wanted in profile']),
	refused('c', ['Unknown Series'])
];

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
		if (pathname === '/api/sonarr/releases') return route.fulfill({ json: searchParams.get('episodeId') === '200' ? RELEASES : [] });
		if (pathname !== '/api/sonarr/missing') return route.fulfill({ json: {} });
		const name = searchParams.get('nome');
		const current = Number(searchParams.get('page'));
		const onlyWithoutRelease = searchParams.get('semLancamento') === '1';
		const direction = { 'busca-recente': -1, 'busca-antiga': 1 }[searchParams.get('ordem') ?? ''];
		const matching = [...BLEACH, ...INAZUMA]
			.filter(({ seriesTitle, isWithoutRelease }) => (!name || seriesTitle.toLowerCase().includes(name.toLowerCase())) && (!onlyWithoutRelease || isWithoutRelease))
			.sort((a, b) => {
				if (!direction) return 0;
				if (!a.lastSearchTime || !b.lastSearchTime) return Number(!a.lastSearchTime) - Number(!b.lastSearchTime);
				return direction * (Date.parse(a.lastSearchTime) - Date.parse(b.lastSearchTime));
			});
		return route.fulfill({
			json: {
				page: current, pageSize: PAGE_SIZE, totalRecords: matching.length, records: matching.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
				...((name || onlyWithoutRelease) && { filteredEpisodeIds: matching.map(({ episodeId }) => episodeId) })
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

test('filters by "Sem lançamento" and sorts by the last search, and a reload keeps both', async ({ page }) => {
	await openMissing(page, '/sonarr/faltantes?nome=inazuma');
	await expect(page.getByText('25 episódios monitorados sem arquivo')).toBeVisible();
	await page.getByRole('button', { name: 'Sem lançamento' }).click();
	await expect(page.getByText('17 episódios sem lançamento')).toBeVisible();
	const firstRow = page.locator('tbody').first();
	await expect(firstRow).toContainText('S01E01');
	await expect(firstRow).toContainText('buscado há 1 dia');

	await page.getByRole('combobox', { name: 'Ordenar por' }).selectOption('Última busca: mais antiga');
	await expect(firstRow).toContainText('S01E25');
	await expect(firstRow).toContainText('buscado há 25 dias');
	await expect(page).toHaveURL('/sonarr/faltantes?nome=inazuma&semLancamento=1&ordem=busca-antiga');

	await page.reload();
	await expect(page.getByText('17 episódios sem lançamento')).toBeVisible();
	await expect(firstRow).toContainText('S01E25');
});

test('"Ver por quê" sums up the refusals in the row and grabs nothing', async ({ page }) => {
	const writes = await openMissing(page, '/sonarr/faltantes?nome=inazuma');
	await page.getByRole('button', { name: 'Ver por quê Inazuma Eleven S01E01' }).click();
	await expect(page.getByText('3 recusados: Modo de idioma (2), qualidade (1), outro (1)')).toBeVisible();
	await page.getByRole('button', { name: 'Ver por quê Inazuma Eleven S01E02' }).click();
	await expect(page.getByText('nenhum resultado')).toBeVisible();
	expect(writes).toEqual([]);
	await page.screenshot({ animations: 'disabled', path: 'test-results/visual/missing-without-release.png', fullPage: true });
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
	// The table scrolls inside its own box, which would hide the actions.
	expect(await page.locator('table').evaluate(({ parentElement: box }) => box!.scrollWidth - box!.clientWidth)).toBe(0);
});
