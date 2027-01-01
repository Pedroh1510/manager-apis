import { expect, test, type Page } from '@playwright/test';
import { RSS_API } from './apiMocks';

const JAPANESE = 'Hitozuma no Kuchibiru wa Kan Chuuhai no Aji ga Shite';
const SERIES_TITLE = 'Chuhai Lips: Canned Flavor of Married Women';
const TAKEN = 'Mezametara Saikyou Soubi';
const LIST_HEADING = { name: 'Nomes no Nyaa' };

const episode = (id: number, episodeNumber: number, state: string) => ({
	id, episodeNumber, title: `Episódio ${episodeNumber}`, airDateUtc: '2026-12-01T12:00:00Z', state, monitored: true, file: null
});
const SERIES = {
	id: 217, tvdbId: 460123, title: SERIES_TITLE, alternateTitles: [], year: 2026, status: 'ended', network: 'AT-X', overview: '', sizeOnDisk: 0,
	episodeFileCount: 1, episodeCount: 3,
	seasons: [{ seasonNumber: 1, monitored: true, episodeFileCount: 1, episodeCount: 3, episodes: [episode(11, 1, 'downloaded'), episode(12, 2, 'missing'), episode(13, 3, 'missing')] }]
};
const EXAMPLES = ['03', '02', '01'].map((number) => `[WF] ${JAPANESE} - ${number} [1080p][pt-BR]`);

interface NyaaName { id: number; name: string; tvdbId: number; seriesTitle: string }

/** Keeps the names in memory and records the searches sent to Sonarr. */
async function openSeries(page: Page, { saved = [] as NyaaName[], theme = 'light' } = {}) {
	let names = saved;
	const searches: unknown[] = [];
	await page.addInitScript((value) => localStorage.setItem('manager-apis-theme', value), theme);
	await page.route('**/api/**', (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname === '/api/config') return route.fulfill({ json: { qbittorrent: false, sonarr: true, sonarrUpload: false, tdarr: false, anilist: false, lingarr: false } });
		if (pathname === '/api/sonarr/series/217') return route.fulfill({ json: SERIES });
		if (pathname === '/api/sonarr/series/217/queue') return route.fulfill({ json: [] });
		if (pathname === '/api/language-mode/series/217') return route.fulfill({ json: { mode: 'subtitled', warning: null, canRetry: false } });
		if (pathname !== '/api/sonarr/episodes/search') return route.fulfill({ json: {} });
		searches.push(route.request().postDataJSON());
		return route.fulfill({ status: 202 });
	});
	await page.route(`${RSS_API}/adm/nyaa-names**`, (route) => {
		const { searchParams } = new URL(route.request().url());
		if (route.request().method() === 'GET') return route.fulfill({ json: names.filter((item) => item.tvdbId === Number(searchParams.get('tvdbId'))) });
		const input = route.request().postDataJSON() as Omit<NyaaName, 'id'>;
		if (input.name === TAKEN) {
			return route.fulfill({ status: 409, json: { statusCode: 409, error: 'Conflict', message: `Name "${TAKEN}" already exists for Reborn as a Space Mercenary (tvdbId 10)` } });
		}
		names = [...names, { id: 5, ...input }];
		return route.fulfill({ status: 201, json: names.at(-1) });
	});
	await page.route(`${RSS_API}/adm/nyaa-names/*`, (route) => {
		const { pathname, searchParams } = new URL(route.request().url());
		if (route.request().method() === 'DELETE') {
			names = names.filter((item) => !pathname.endsWith(`/${item.id}`));
			return route.fulfill({ status: 204 });
		}
		const examples = searchParams.get('name') === JAPANESE ? EXAMPLES : [];
		return route.fulfill({ json: { total: examples.length, examples } });
	});
	await page.goto('/sonarr/217');
	await expect(page.getByRole('heading', LIST_HEADING)).toBeVisible();
	return searches;
}

async function previewName(page: Page, name: string) {
	await page.getByLabel('Nome como aparece no Nyaa').fill(name);
	await page.getByRole('button', { name: 'Ver prévia' }).click();
}

const savedName = (page: Page) => page.getByRole('region', LIST_HEADING).getByRole('listitem').filter({ hasText: JAPANESE });

test('previews, saves, searches the missing episodes on request, and deletes', async ({ page }) => {
	const searches = await openSeries(page);
	await expect(page.getByText('Nenhum nome salvo para esta série')).toBeVisible();

	await previewName(page, JAPANESE);
	await expect(page.getByText('3 lançamentos com este nome')).toBeVisible();
	await expect(page.getByText(EXAMPLES[0])).toBeVisible();

	await page.getByRole('button', { name: 'Salvar nome' }).click();
	await expect(savedName(page)).toHaveCount(1);
	expect(searches).toEqual([]);

	await page.getByRole('button', { name: 'Buscar faltantes desta série' }).click();
	await expect(page.getByText('Busca enviada')).toBeVisible();
	expect(searches).toEqual([{ episodeIds: [12, 13] }]);

	await page.getByRole('button', { name: `Apagar ${JAPANESE}` }).click();
	await page.getByRole('dialog', { name: 'Apagar nome' }).getByRole('button', { name: 'Apagar' }).click();
	await expect(page.getByText('Nenhum nome salvo para esta série')).toBeVisible();
});

test('warns about a name without releases and says whose a repeated name is', async ({ page }) => {
	await openSeries(page);
	await previewName(page, TAKEN);
	await expect(page.getByText(/Nenhum lançamento com este nome/)).toBeVisible();
	await page.getByRole('button', { name: 'Salvar nome' }).click();
	await expect(page.getByText('Este nome já é da série Reborn as a Space Mercenary.')).toBeVisible();
});

const SAVED: NyaaName[] = [{ id: 1, name: `${JAPANESE} OVA`, tvdbId: SERIES.tvdbId, seriesTitle: SERIES_TITLE }];

for (const theme of ['light', 'dark']) {
	test(`nyaa names look (${theme})`, async ({ page }) => {
		await openSeries(page, { saved: SAVED, theme });
		await previewName(page, JAPANESE);
		await expect(page.getByText('3 lançamentos com este nome')).toBeVisible();
		await page.screenshot({ animations: 'disabled', path: `test-results/visual/nyaa-names-${theme}.png`, fullPage: true });
	});
}

test('fits a tablet without horizontal scroll', async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await openSeries(page, { saved: SAVED });
	await previewName(page, JAPANESE);
	await expect(page.getByText('3 lançamentos com este nome')).toBeVisible();
	expect(await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
});
