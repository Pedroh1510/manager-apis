import { expect, test, type Page } from '@playwright/test';
import { mockApis } from './apiMocks';

const THEMES = ['light', 'dark'] as const;
const SHOTS_DIR = 'test-results/visual';

async function open(page: Page, path: string, theme: (typeof THEMES)[number]) {
	page.on('pageerror', (error) => console.error(`[pageerror] ${error.message}`));
	page.on('console', (message) => {
		if (message.type() === 'error') console.error(`[console] ${message.text()}`);
	});
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await mockApis(page);
	await page.goto(path);
	await page.evaluate(() => document.fonts.ready);
}

for (const theme of THEMES) {
	test.describe(`${theme} theme`, () => {
		test('mangas list', async ({ page }) => {
			await open(page, '/mangas/list', theme);
			await expect(page.getByText('Kagurabachi')).toBeVisible();
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/mangas-list-${theme}.png`, fullPage: true });
		});

		test('mangas list with no match', async ({ page }) => {
			await open(page, '/mangas/list?q=zzz', theme);
			await expect(page.getByText('Nenhum mangá com esses filtros')).toBeVisible();
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/mangas-list-no-match-${theme}.png` });
		});

		test('manga detail with missing chapters', async ({ page }) => {
			await open(page, '/mangas/1', theme);
			await expect(page.getByRole('heading', { name: 'Bleach' })).toBeVisible();
			await page.getByRole('button', { name: 'Verificar faltantes' }).click();
			await expect(page.getByText('Capítulo 5')).toBeVisible();
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/manga-detail-${theme}.png`, fullPage: true });
		});

		test('status with migrations and queues', async ({ page }) => {
			await open(page, '/status', theme);
			await expect(page.getByText('1760000000000_add-connector-priority')).toBeVisible();
			await expect(page.getByRole('button', { name: 'Executar migrations' })).toHaveCount(0);
			await expect(page.getByTestId('queue-card-Scan process')).toBeVisible();
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/status-${theme}.png`, fullPage: true });
		});

		test('queues page', async ({ page }) => {
			await open(page, '/filas', theme);
			await expect(page.getByTestId('queue-card-connector-mangeek')).toBeVisible();
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/queues-${theme}.png` });
		});

		for (const [name, path, ready] of [
			['anime-admin', '/anime-rss/admin', 'Kagurabachi - 03'],
			['rss-query', '/anime-rss/rss', 'Kagurabachi - 03'],
			['mangas-admin', '/mangas/admin', 'Salvar cookie']
		] as const) {
			test(`${name} page`, async ({ page }) => {
				await open(page, path, theme);
				await expect(page.getByText(ready).first()).toBeVisible();
				await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/${name}-${theme}.png` });
			});
		}

		test('add rss item drawer', async ({ page }) => {
			await open(page, '/anime-rss/rss', theme);
			await page.getByRole('button', { name: 'Adicionar item' }).click();
			await page.getByLabel('Título', { exact: true }).fill('Sousou no Frieren');
			await page.getByLabel('Temporada').fill('1');
			await page.getByLabel('Episódio').fill('28');
			await page.getByLabel('Magnet').fill('http://nao-e-magnet');
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/add-rss-item-invalid-${theme}.png` });
			await page.getByLabel('Magnet').fill(`magnet:?xt=urn:btih:${'a'.repeat(40)}`);
			await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
			await expect(page.getByText('Já existe item com esse título')).toBeVisible();
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/add-rss-item-duplicate-${theme}.png` });
		});

		test('add manga drawer', async ({ page }) => {
			await open(page, '/mangas/list', theme);
			await page.getByRole('button', { name: 'Adicionar mangá' }).click();
			await expect(page.getByRole('dialog', { name: 'Adicionar mangá' })).toBeVisible();
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/add-manga-drawer-${theme}.png` });
		});
	});
}

test('fonts are served locally', async ({ page }) => {
	const externalFontRequests: string[] = [];
	page.on('request', (request) => {
		if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) externalFontRequests.push(request.url());
	});
	await open(page, '/mangas/list', 'light');
	const loaded = await page.evaluate(async () => {
		const [inter, mono] = await Promise.all([
			document.fonts.load('14px Inter', 'Mangás'),
			document.fonts.load('12px "JetBrains Mono"', 'mangeek')
		]);
		return { inter: inter.map((face) => face.family), mono: mono.map((face) => face.family) };
	});
	expect(loaded.inter).toContain('Inter');
	expect(loaded.mono).toContain('JetBrains Mono');
	expect(externalFontRequests).toEqual([]);
});
