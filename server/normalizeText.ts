/**
 * Lowercase without diacritics, so "Kyojín" and "kyojin" are one name; same rule as the SPA's name filters.
 * @example normalizeText(title).includes(normalizeText(name))
 */
export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}
