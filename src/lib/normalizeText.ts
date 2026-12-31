/**
 * Lowercase without diacritics, so "acao" finds "Ação".
 * @example normalizeText(title).includes(normalizeText(query.trim()))
 */
export function normalizeText(text: string): string {
	return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}
