import { expect, test, type Page } from '@playwright/test';
import { MANGAS_API, mockApis, PLUGINS } from './apiMocks';

const SHOTS_DIR = 'test-results/visual';

const suggestion = {
	idSuggestion: 1,
	idManga: 1,
	title: 'Solo Leveling',
	idPlugin: 'mangeek',
	idMangaPlugin: 'solo-leveling',
	titlePlugin: 'Na Honjaman Level Up: O Caçador Mais Fraco de Todos',
	score: 0.913,
	band: 'strong',
	origin: 'both',
	titleSimilarity: 0.87,
	coverReferenceType: 'link',
	coverReferenceIdPlugin: 'nexustoons',
	coverReferenceIdMangaPlugin: 'solo-leveling-ref',
	referenceTitle: 'Na Honjaman Level Up',
	matchedTitle: 'Na Honjaman Level Up: O Caçador Mais Fraco de Todos'
};

/** As stored before the references were recorded: none of the new fields. */
const olderSuggestion = {
	idSuggestion: 3,
	idManga: 3,
	title: 'Black Clover',
	idPlugin: 'mangeek',
	idMangaPlugin: 'black-clover',
	titlePlugin: 'Trevo Negro',
	score: 0.82,
	band: 'possible',
	origin: 'cover',
	titleSimilarity: 0
};

const titleOnlySuggestion = {
	...suggestion,
	idSuggestion: 4,
	idManga: 4,
	title: 'Bleach',
	idMangaPlugin: 'bleach',
	titlePlugin: 'Bleach (Colorido)',
	score: null,
	origin: 'title',
	titleSimilarity: 0.94,
	coverReferenceType: null,
	coverReferenceIdPlugin: null,
	coverReferenceIdMangaPlugin: null,
	referenceTitle: 'Bleach',
	matchedTitle: 'Bleach (Colorido)'
};

const conflict = {
	...suggestion,
	idSuggestion: 2,
	idMangaPlugin: 'duplicado',
	titlePlugin: 'Item duplicado',
	score: 0.85,
	band: 'possible',
	origin: 'cover',
	conflictIdManga: 2,
	conflictTitle: 'Nivelamento Solo'
};

const coverSvg = (path: string) => {
	const hue = [...path].reduce((sum, char) => sum + char.charCodeAt(0) * 7, 0) % 360;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420"><rect width="300" height="420" fill="hsl(${hue} 60% 45%)"/><circle cx="150" cy="210" r="90" fill="white"/></svg>`;
};

async function openPage(page: Page, width: number) {
	await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
	await mockApis(page);
	await page.route(`${MANGAS_API}/mangas/**`, (route) => {
		const { pathname } = new URL(route.request().url());
		if (pathname.includes('/cover/') || pathname.endsWith('/cover')) {
			return route.fulfill({ contentType: 'image/svg+xml', body: coverSvg(pathname) });
		}
		if (pathname === '/mangas/adm/suggestions') return route.fulfill({ json: { suggestions: [suggestion, olderSuggestion, titleOnlySuggestion], conflicts: [conflict] } });
		return route.fallback();
	});
	await page.goto('/mangas/sugestoes');
}

async function compare(page: Page, title: string) {
	await page.getByRole('button', { name: `Comparar capas de ${title}` }).click();
	const dialog = page.getByRole('dialog', { name: 'Comparar capas' });
	await expect(dialog).toBeVisible();
	return dialog;
}

const hasHorizontalScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

for (const [title, count] of [
	[suggestion.titlePlugin, 2],
	[conflict.titlePlugin, 3]
] as const) {
	for (const width of [1440, 375]) {
		test(`compares ${count} covers in real size at ${width}px`, async ({ page }) => {
			await openPage(page, width);
			const dialog = await compare(page, title);
			const covers = dialog.getByRole('img');
			await expect(covers).toHaveCount(count);
			const boxes = await covers.evaluateAll((images) =>
				images.map((image) => {
					const { x, y, width: w, height: h } = image.getBoundingClientRect();
					return { x, y, w, h };
				})
			);
			for (const [index, box] of boxes.entries()) {
				expect([Math.round(box.w), Math.round(box.h)]).toEqual([300, 420]);
				if (index === 0) continue;
				if (width === 1440) {
					expect(box.y).toBe(boxes[0].y);
					expect(box.x).toBeGreaterThan(boxes[index - 1].x);
				} else {
					expect(box.x).toBe(boxes[0].x);
					expect(box.y).toBeGreaterThan(boxes[index - 1].y);
				}
			}
			// The decision stays reachable without scrolling past the covers.
			await expect(dialog.getByRole('button', { name: 'Recusar' })).toBeInViewport({ ratio: 1 });
			await expect(dialog.getByRole('button', { name: 'Aceitar' })).toHaveCount(count === 2 ? 1 : 0);
			expect(await hasHorizontalScroll(page)).toBe(false);
			await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/suggestions-compare-${count}-${width}.png` });

			await covers.last().scrollIntoViewIfNeeded();
			await expect(covers.last()).toBeInViewport({ ratio: 0.9 });
			await page.keyboard.press('Escape');
			await expect(dialog).toBeHidden();
			await expect(page.getByRole('button', { name: `Comparar capas de ${title}` })).toBeFocused();
		});
	}
}

test('closes on a click outside', async ({ page }) => {
	await openPage(page, 1440);
	const dialog = await compare(page, suggestion.titlePlugin);
	await page.mouse.click(5, 450);
	await expect(dialog).toBeHidden();
});

for (const width of [1440, 375]) {
	test(`shows the origin of each suggestion at ${width}px`, async ({ page }) => {
		await openPage(page, width);
		const cards = page.getByTestId('suggestion');
		for (const [index, origin] of ['Capa + título', 'Capa', 'Título', 'Capa'].entries()) {
			await expect(cards.nth(index).getByText(origin, { exact: true })).toBeVisible();
		}
		await expect(cards.nth(2).getByText('94%')).toBeVisible();
		await page.screenshot({ animations: 'disabled', fullPage: true, path: `${SHOTS_DIR}/suggestions-${width}.png` });
	});

	test(`shows the matched reference and the titles at ${width}px`, async ({ page }) => {
		await openPage(page, width);
		const dialog = await compare(page, suggestion.titlePlugin);
		await expect(dialog.getByRole('img').first()).toHaveAttribute('src', /\/mangas\/nexustoons\/cover\/solo-leveling-ref$/);
		await expect(dialog.getByText(/^Capa do nexus ?toons$/i)).toBeVisible();
		const titles = dialog.getByRole('region', { name: 'Títulos comparados' });
		await titles.scrollIntoViewIfNeeded();
		await expect(titles).toContainText(suggestion.referenceTitle);
		await expect(titles).toContainText(suggestion.matchedTitle);
		await expect(titles).toContainText('87%');
		expect(await hasHorizontalScroll(page)).toBe(false);
		await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/suggestions-titles-${width}.png` });
	});

	test(`falls back to the fixed cover at ${width}px`, async ({ page }) => {
		await openPage(page, width);
		const older = await compare(page, olderSuggestion.titlePlugin);
		await expect(older.getByRole('img').first()).toHaveAttribute('src', /\/mangas\/adm\/3\/cover$/);
		await expect(older.getByText('Referência não registrada')).toBeVisible();
		await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/suggestions-unregistered-${width}.png` });
		await page.keyboard.press('Escape');

		const titleOnly = await compare(page, titleOnlySuggestion.titlePlugin);
		await expect(titleOnly.getByText('Capa do mangá')).toBeVisible();
		await expect(titleOnly.getByText('Referência não registrada')).toHaveCount(0);
	});
}

const REFERENCE_COVER = '**/mangas/nexustoons/cover/solo-leveling-ref';
const MANGA_COVER = '**/mangas/adm/1/cover';
const notFound = { status: 404, json: { message: 'Cover not found' } };

for (const width of [1440, 375]) {
	test(`shows the manga cover with a warning when the disabled connector has no cover at ${width}px`, async ({ page }) => {
		await openPage(page, width);
		await page.route(REFERENCE_COVER, (route) => route.fulfill(notFound));
		await page.route('**/mangas/plugins', (route) =>
			route.fulfill({ json: [...PLUGINS, { id: 'nexustoons', name: 'Nexus Toons', enabled: false }] })
		);
		await page.reload();
		const dialog = await compare(page, suggestion.titlePlugin);
		await expect(dialog.getByText('capa do conector desligado não disponível')).toBeVisible();
		const cover = dialog.getByRole('img').first();
		await expect(cover).toHaveAttribute('src', /\/mangas\/adm\/1\/cover$/);
		await expect.poll(() => cover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
		await expect(dialog.getByText('Capa do mangá')).toBeVisible();
		expect(await hasHorizontalScroll(page)).toBe(false);
		await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/suggestions-disabled-reference-${width}.png` });
	});
}

test('keeps the initials and the warning when no reference cover loads', async ({ page }) => {
	await openPage(page, 1440);
	for (const url of [REFERENCE_COVER, MANGA_COVER]) await page.route(url, (route) => route.fulfill(notFound));
	const dialog = await compare(page, suggestion.titlePlugin);
	await expect(dialog.getByText('capa de referência não disponível')).toBeVisible();
	await expect(dialog.getByText('SL', { exact: true })).toBeVisible();
});
