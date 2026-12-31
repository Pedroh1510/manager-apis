import { expect, test, type Page } from '@playwright/test';

const HALF_SAVED = 'O perfil no Sonarr já mudou para "Any · EN + tradução", mas o Lingarr não foi atualizado: timeout';
const NOT_MARKED = 'A série ainda não está marcada para tradução no Lingarr';

const series = {
	id: 1, title: 'Monster Eater', alternateTitles: [], year: 2026, status: 'continuing', network: 'TOKYO MX', overview: '', sizeOnDisk: 0,
	episodeFileCount: 0, episodeCount: 12, seasons: []
};

/** Keeps the mode like the server does; the first `failures` changes save Sonarr only. */
async function openSeries(page: Page, { failures = 0 } = {}) {
	const saved: string[] = [];
	let state = { mode: 'subtitled', warning: null as string | null, canRetry: false };
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: true } });
		if (pathname === '/api/sonarr/series/1') return route.fulfill({ json: series });
		if (pathname === '/api/sonarr/series/1/queue') return route.fulfill({ json: [] });
		if (pathname === '/api/translations/series') return route.fulfill({ json: [] });
		if (pathname !== '/api/language-mode/series/1') return route.fulfill({ json: {} });
		if (route.request().method() === 'GET') return route.fulfill({ json: state });
		const { mode } = route.request().postDataJSON() as { mode: string };
		saved.push(mode);
		const isHalfSaved = saved.length <= failures;
		state = { mode, warning: isHalfSaved ? NOT_MARKED : null, canRetry: isHalfSaved };
		return isHalfSaved ? route.fulfill({ status: 502, json: { error: HALF_SAVED } }) : route.fulfill({ json: state });
	});
	await page.goto('/sonarr/1');
	return saved;
}

const modeSelect = (page: Page) => page.getByRole('combobox', { name: 'Modo de idioma' });

test('changes the language mode and keeps it after a reload', async ({ page }) => {
	const saved = await openSeries(page);
	await expect(modeSelect(page)).toHaveValue('subtitled');
	await modeSelect(page).selectOption('Dublado pt-BR');
	await expect(page.getByText('Modo de idioma: Dublado pt-BR')).toBeVisible();
	expect(saved).toEqual(['dubbed']);

	await page.reload();
	await expect(modeSelect(page)).toHaveValue('dubbed');
});

test('a half saved change shows the real state and can be retried', async ({ page }) => {
	const saved = await openSeries(page, { failures: 1 });
	await modeSelect(page).selectOption('Legenda EN + tradução');
	await expect(page.getByText(HALF_SAVED)).toBeVisible();
	await expect(page.getByText(NOT_MARKED)).toBeVisible();
	await expect(modeSelect(page)).toHaveValue('translated');
	await page.screenshot({ path: 'test-results/visual/language-mode.png' });

	await page.getByRole('button', { name: 'Tentar de novo' }).click();
	await expect(page.getByText(NOT_MARKED)).toBeHidden();
	expect(saved).toEqual(['translated', 'translated']);
});
