import { expect, test, type Page } from '@playwright/test';

const FAILED = { id: 5, title: 'Andor - S01E01 - Kassa', seriesId: null, failedAt: '2026-12-30T11:58:00Z', reason: 'connection refused' };
const QUEUED = { id: 8, title: 'Primal - S01E08 - Coven of the Damned', seriesId: 1, createdAt: '2026-12-31T11:58:00Z' };

/** Keeps the queue like Lingarr does: a retry queues a new request and the old failure stops counting. */
async function openTranslations(page: Page, theme = 'light') {
	const actions: string[] = [];
	const running = { id: 7, title: 'Primal - S01E07 - Plague of Madness', seriesId: 1, startedAt: new Date(Date.now() - 125_000).toISOString(), translatedLines: 128 };
	let queue = {
		queued: [QUEUED], translating: [running], failed: [FAILED],
		completed: [{ id: 4, title: 'Primal - S01E06 - Scent of Prey', seriesId: 1, completedAt: '2026-12-29T13:02:00Z' }], completedTotal: 1, completedLastWeek: 1
	};
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: true } });
		if (pathname === '/api/translations') return route.fulfill({ json: queue });
		if (pathname === '/api/translations/translator') return route.fulfill({ json: { state: 'offline', model: 'legendas-ptbr', hasModel: false, reason: 'fetch failed (EHOSTUNREACH)' } });
		if (route.request().method() !== 'POST') return route.fulfill({ json: {} });
		actions.push(pathname);
		queue = pathname.endsWith('/retry') ? { ...queue, failed: [], queued: [...queue.queued, { ...FAILED, id: 9, createdAt: '2026-12-31T12:00:00Z' }] } : { ...queue, queued: queue.queued.filter(({ id }) => id !== QUEUED.id) };
		return route.fulfill({ status: 202 });
	});
	await page.goto('/sonarr/traducoes');
	await expect(page.getByText(running.title)).toBeVisible();
	return actions;
}

for (const theme of ['light', 'dark']) {
	test(`shows the running translation and the stuck queue warning (${theme})`, async ({ page }) => {
		await openTranslations(page, theme);
		await expect(page.getByText('128 linhas traduzidas')).toBeVisible();
		await expect(page.getByText('Fila parada: PC desligado ou Ollama fora')).toBeVisible();
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/translations-${theme}.png`, fullPage: true });
	});
}

test('retries a failure and cancels a queued translation after confirming', async ({ page }) => {
	const actions = await openTranslations(page);
	await page.getByRole('tab', { name: 'Falhas' }).click();
	await page.getByRole('button', { name: `Tentar de novo: ${FAILED.title}` }).click();
	await expect(page.getByText('Nenhuma falha')).toBeVisible();

	await page.getByRole('tab', { name: 'Fila' }).click();
	await expect(page.getByText(FAILED.title)).toBeVisible();
	await page.getByRole('button', { name: `Cancelar: ${QUEUED.title}` }).click();
	expect(actions).toEqual(['/api/translations/5/retry']);
	await page.getByRole('button', { name: 'Cancelar tradução' }).click();
	await expect(page.getByText(QUEUED.title)).toBeHidden();
	expect(actions).toEqual(['/api/translations/5/retry', '/api/translations/8/cancel']);
});

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openTranslations(page);
	await page.screenshot({ animations: 'disabled', path: 'test-results/visual/translations-tablet.png', fullPage: true });
	// The sidebar keeps the document from scrolling, so <main> is what would overflow.
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
