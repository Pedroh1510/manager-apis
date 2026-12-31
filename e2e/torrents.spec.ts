import { expect, test, type Page } from '@playwright/test';

const torrent = (hash: string, name: string, progress: number, etaSeconds: number | null) => ({
	hash, name, progress, downloadSpeed: progress * 1_000_000, etaSeconds, category: 'anime', addedOn: 1_798_000_000
});

const SUMMARY = {
	counts: { downloading: 3, completed: 1, queued: 0, stopped: 0 },
	overallEtaSeconds: 600,
	etaUnknownCount: 1,
	active: [torrent('a', 'Pokémon - 01', 0.9, 60), torrent('b', 'Bleach - 01', 0.2, 600), torrent('c', 'Pokemon - 02', 0.5, null)]
};

async function openTorrents(page: Page, theme = 'light') {
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: true, sonarr: false, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false } });
		if (pathname === '/api/qbittorrent/torrents') return route.fulfill({ json: SUMMARY });
		return route.fulfill({ json: {} });
	});
	await page.goto('/torrents');
	await expect(names(page)).toHaveText(['Pokémon - 01', 'Bleach - 01', 'Pokemon - 02']);
}

const names = (page: Page) => page.locator('tbody tr td:first-child');

test('keeps column, direction and name filter after a reload', async ({ page }) => {
	await openTorrents(page);
	await page.getByRole('button', { name: 'Progresso' }).click();
	await expect(names(page)).toHaveText(['Pokémon - 01', 'Pokemon - 02', 'Bleach - 01']);
	await page.getByRole('button', { name: 'Nome' }).click();
	await expect(names(page)).toHaveText(['Bleach - 01', 'Pokémon - 01', 'Pokemon - 02']);
	await page.getByRole('button', { name: 'Nome' }).click();
	await expect(names(page)).toHaveText(['Pokemon - 02', 'Pokémon - 01', 'Bleach - 01']);
	await page.getByRole('searchbox', { name: 'Filtrar pelo nome' }).fill('POKEMON');
	await expect(names(page)).toHaveText(['Pokemon - 02', 'Pokémon - 01']);
	await expect(page).toHaveURL('/torrents?ordem=nome&dir=desc&nome=POKEMON');

	await page.reload();
	await expect(names(page)).toHaveText(['Pokemon - 02', 'Pokémon - 01']);
	await expect(page.getByRole('searchbox')).toHaveValue('POKEMON');
	await expect(page.getByRole('columnheader', { name: 'Nome' })).toHaveAttribute('aria-sort', 'descending');
});

for (const theme of ['light', 'dark']) {
	test(`shows the sorted column (${theme})`, async ({ page }) => {
		await openTorrents(page, theme);
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/torrents-${theme}.png`, fullPage: true });
	});
}

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openTorrents(page);
	await page.screenshot({ animations: 'disabled', path: 'test-results/visual/torrents-tablet.png', fullPage: true });
	// The sidebar keeps the document from scrolling, so <main> is what would overflow.
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
