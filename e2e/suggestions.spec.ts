import { expect, test, type Page } from '@playwright/test';
import { MANGAS_API, mockApis } from './apiMocks';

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
	titleSimilarity: 0
};

const conflict = {
	...suggestion,
	idSuggestion: 2,
	idMangaPlugin: 'duplicado',
	titlePlugin: 'Item duplicado',
	score: 0.85,
	band: 'possible',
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
		if (pathname === '/mangas/adm/suggestions') return route.fulfill({ json: { suggestions: [suggestion], conflicts: [conflict] } });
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
