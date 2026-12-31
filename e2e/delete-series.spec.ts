import { expect, test, type Page } from '@playwright/test';

const summary = (id: number, title: string, status: string) => ({
	id, title, alternateTitles: [], year: 2026, status, network: 'TOKYO MX', overview: '', sizeOnDisk: 0, episodeFileCount: 0, episodeCount: 12, added: '2026-10-01T00:00:00Z'
});
const LIBRARY = [summary(1, 'Monster Eater', 'ended'), summary(2, 'Monster Hunter', 'ended'), summary(3, 'Monster Musume', 'continuing')];
const FILTERED = '/sonarr?q=monster&status=ended';

/** Fake Sonarr: a deleted series leaves the list and answers 404, like the server does. */
async function fakeSonarr(page: Page) {
	const deleted = new Set<number>();
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false } });
		if (pathname === '/api/sonarr/series') return route.fulfill({ json: LIBRARY.filter(({ id }) => !deleted.has(id)) });
		if (pathname.startsWith('/api/language-mode/')) return route.fulfill({ json: { mode: 'subtitled', warning: null, canRetry: false } });
		if (pathname.endsWith('/queue')) return route.fulfill({ json: [] });
		const id = Number(/^\/api\/sonarr\/series\/(\d+)$/.exec(pathname)?.[1]);
		if (!id) return route.fulfill({ json: {} });
		const series = LIBRARY.find((item) => item.id === id && !deleted.has(id));
		if (!series) return route.fulfill({ status: 404, json: { error: `série ${id} não encontrada no Sonarr` } });
		if (route.request().method() !== 'DELETE') return route.fulfill({ json: { ...series, seasons: [] } });
		deleted.add(id);
		return route.fulfill({ status: 204 });
	});
}

async function deleteSeries(page: Page) {
	await page.getByRole('button', { name: 'Apagar série' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Apagar', exact: true }).click();
	await expect(page.getByText('Série Monster Eater apagada')).toBeVisible();
}

test('deleting a series returns to the filtered library without it', async ({ page }) => {
	await fakeSonarr(page);
	await page.goto(FILTERED);
	await page.getByRole('link', { name: /Monster Eater/ }).click();
	await expect(page).toHaveURL('/sonarr/1');
	await deleteSeries(page);

	await expect(page).toHaveURL(FILTERED);
	await expect(page.getByRole('link', { name: /Monster Hunter/ })).toBeVisible();
	await expect(page.getByRole('link', { name: /Monster Eater/ })).toBeHidden();
	await expect(page.getByRole('link', { name: /Monster Musume/ })).toBeHidden();

	await page.goForward();
	await expect(page).toHaveURL('/sonarr/1');
	await expect(page.getByText('Série apagada', { exact: true })).toBeVisible();
	await page.screenshot({ path: 'test-results/visual/series-deleted.png' });
	await page.getByRole('link', { name: 'Voltar para Séries' }).click();
	await expect(page).toHaveURL('/sonarr');
});

test('deleting a series opened by a direct link goes to the library', async ({ page }) => {
	await fakeSonarr(page);
	await page.goto('/sonarr/1');
	await deleteSeries(page);
	await expect(page).toHaveURL('/sonarr');
	await expect(page.getByRole('link', { name: /Monster Eater/ })).toBeHidden();
});
