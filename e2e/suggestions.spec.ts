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

const DISMISSED = [
	{ ...olderSuggestion, idSuggestion: 11, idMangaPlugin: 'recusado-antigo', titlePlugin: 'Recusado antigo', decidedAt: '2026-12-01T15:00:00.000Z' },
	{ ...suggestion, idSuggestion: 12, idMangaPlugin: 'recusado-novo', decidedAt: '2027-01-01T15:00:00.000Z' }
];
const dismissedConflict = {
	...conflict,
	idSuggestion: 13,
	idMangaPlugin: 'duplicado-recusado',
	titlePlugin: 'Duplicado recusado',
	decidedAt: '2026-12-20T15:00:00.000Z'
};

const coverSvg = (path: string) => {
	const hue = [...path].reduce((sum, char) => sum + char.charCodeAt(0) * 7, 0) % 360;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420"><rect width="300" height="420" fill="hsl(${hue} 60% 45%)"/><circle cx="150" cy="210" r="90" fill="white"/></svg>`;
};

async function openPage(page: Page, width: number, path = '/mangas/sugestoes') {
	const restoredIds = new Set<number>();
	await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
	await mockApis(page);
	await page.route(`${MANGAS_API}/mangas/**`, (route) => {
		const { pathname, searchParams } = new URL(route.request().url());
		if (pathname.includes('/cover/') || pathname.endsWith('/cover')) {
			return route.fulfill({ contentType: 'image/svg+xml', body: coverSvg(pathname) });
		}
		const restored = pathname.match(/^\/mangas\/adm\/suggestions\/(\d+)\/restore$/);
		if (restored) {
			restoredIds.add(Number(restored[1]));
			return route.fulfill({ json: { idSuggestion: Number(restored[1]), status: 'pending' } });
		}
		if (pathname === '/mangas/adm/suggestions') {
			const isRestored = ({ idSuggestion }: { idSuggestion: number }) => restoredIds.has(idSuggestion);
			if (searchParams.get('status') === 'dismissed') {
				return route.fulfill({
					json: { suggestions: DISMISSED.filter((s) => !isRestored(s)), conflicts: [dismissedConflict].filter((s) => !isRestored(s)) }
				});
			}
			return route.fulfill({
				json: {
					suggestions: [suggestion, olderSuggestion, titleOnlySuggestion, ...DISMISSED.filter(isRestored)],
					conflicts: [conflict, ...[dismissedConflict].filter(isRestored)]
				}
			});
		}
		return route.fallback();
	});
	await page.goto(path);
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

for (const width of [1440, 375]) {
	test(`lists the dismissed suggestions, the latest first, at ${width}px`, async ({ page }) => {
		await openPage(page, width);
		await page.getByRole('tab', { name: 'Recusadas' }).click();
		await expect(page).toHaveURL(/aba=recusadas/);
		const cards = page.getByTestId('dismissed-suggestion');
		await expect(cards).toHaveCount(3);
		for (const [index, date] of ['01/01/2027', '20/12/2026', '01/12/2026'].entries()) {
			await expect(cards.nth(index)).toContainText(`Recusada em ${date}`);
		}
		const [manga, catalog] = await cards.first().getByRole('img').evaluateAll((images) => images.map((image) => image.getBoundingClientRect().toJSON()));
		expect(catalog.y).toBe(manga.y);
		expect(catalog.x).toBeGreaterThan(manga.x);
		expect(await hasHorizontalScroll(page)).toBe(false);
		await page.screenshot({ animations: 'disabled', fullPage: true, path: `${SHOTS_DIR}/suggestions-dismissed-${width}.png` });
	});
}

test('undoes a dismissed suggestion from the list', async ({ page }) => {
	await openPage(page, 1440, '/mangas/sugestoes?aba=recusadas');
	const card = page.getByTestId('dismissed-suggestion').filter({ hasText: 'Recusado antigo' });
	await card.getByRole('button', { name: 'Desfazer' }).click();
	await expect(card).toHaveCount(0);
	await page.getByRole('tab', { name: 'Pendentes' }).click();
	await expect(page.getByTestId('suggestion').filter({ hasText: 'Recusado antigo' })).toBeVisible();
});

test('undoes from the comparison, and a linked item comes back as a possible duplicate', async ({ page }) => {
	await openPage(page, 1440, '/mangas/sugestoes?aba=recusadas');
	const dialog = await compare(page, dismissedConflict.titlePlugin);
	await expect(dialog.getByRole('button', { name: /Aceitar|Recusar/ })).toHaveCount(0);
	await page.screenshot({ animations: 'disabled', path: `${SHOTS_DIR}/suggestions-dismissed-compare.png` });
	await dialog.getByRole('button', { name: 'Desfazer' }).click();
	await expect(dialog).toBeHidden();
	await page.getByRole('tab', { name: 'Pendentes' }).click();
	await expect(page.getByRole('region', { name: 'Possíveis duplicatas' })).toContainText(dismissedConflict.titlePlugin);
});

test('shows the reason when the undo fails', async ({ page }) => {
	await openPage(page, 1440, '/mangas/sugestoes?aba=recusadas');
	const message = 'Suggestion 12 is no longer dismissed';
	await page.route('**/mangas/adm/suggestions/12/restore', (route) => route.fulfill({ status: 409, json: { error: 'ConflictError', message } }));
	await page.getByTestId('dismissed-suggestion').first().getByRole('button', { name: 'Desfazer' }).click();
	await expect(page.getByText(message)).toBeVisible();
});
