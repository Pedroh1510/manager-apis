import { expect, test, type Page } from '@playwright/test';
import { KEPT, PENDENCY_REPORT, STALLED } from '../src/features/pendencies/test/fixtures';
import type { PendencyReport } from '../src/features/pendencies/services/types';
import { mockApis } from './apiMocks';

/** Keeps what was ignored like the server does, so it is still there after a reload. */
async function openPendencies(page: Page, theme = 'light') {
	const ignoredKeys = new Set(PENDENCY_REPORT.groups.flatMap(({ ignored }) => ignored.map(({ key }) => key)));
	const report = (): PendencyReport => {
		const groups = PENDENCY_REPORT.groups.map((group) => {
			const all = [...group.items, ...group.ignored];
			return { ...group, items: all.filter(({ key }) => !ignoredKeys.has(key)), ignored: all.filter(({ key }) => ignoredKeys.has(key)) };
		});
		return { groups, count: groups.reduce((total, { items }) => total + items.length, 0) };
	};
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await mockApis(page);
	await page.route('**/api/pendencies', (route) => route.fulfill({ json: report() }));
	await page.route('**/api/pendencies/ignored', (route) => {
		const { key, ignored } = route.request().postDataJSON() as { key: string; ignored: boolean };
		if (ignored) ignoredKeys.add(key);
		else ignoredKeys.delete(key);
		return route.fulfill({ status: 204 });
	});
	await page.goto('/pendencias');
	await expect(page.getByText('3 para resolver')).toBeVisible();
}

for (const theme of ['light', 'dark']) {
	test(`groups the pendencies and counts them in the menu (${theme})`, async ({ page }) => {
		await openPendencies(page, theme);
		await expect(page.getByRole('link', { name: 'Pendências 3' })).toBeVisible();
		await expect(page.getByRole('region', { name: 'Torrent parado' }).getByRole('listitem')).toHaveCount(2);
		await expect(page.getByRole('region', { name: 'Erro de transcode' })).toContainText('Indisponível');
		await expect(page.getByRole('link', { name: KEPT.title })).toHaveAttribute('href', '/sonarr/217');
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/pendencies-${theme}.png`, fullPage: true });
	});
}

test('ignores a pendency, keeps it ignored after a reload and undoes it', async ({ page }) => {
	await openPendencies(page);
	await page.getByRole('button', { name: `Ignorar: ${STALLED[0].title}` }).click();
	await expect(page.getByRole('link', { name: 'Pendências 2' })).toBeVisible();

	await page.reload();
	await expect(page.getByText('2 para resolver')).toBeVisible();
	await expect(page.getByText(STALLED[0].title)).toBeHidden();
	await page.getByText('Ignorados (2)').click();
	await expect(page.getByText(STALLED[0].title)).toBeVisible();
	await page.screenshot({ animations: 'disabled', path: 'test-results/visual/pendencies-ignored.png', fullPage: true });

	await page.getByRole('button', { name: `Desfazer: ${STALLED[0].title}` }).click();
	await expect(page.getByRole('link', { name: 'Pendências 3' })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Torrent parado' }).getByText(STALLED[0].title)).toBeVisible();
});

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openPendencies(page);
	// The sidebar keeps the document from scrolling, so <main> is what would overflow.
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
