import type { MissingSort } from '../services/types';

export const MISSING_SORTS: ReadonlyArray<{ value: MissingSort; label: string }> = [
	{ value: '', label: 'Exibição mais recente' },
	{ value: 'busca-recente', label: 'Última busca: mais recente' },
	{ value: 'busca-antiga', label: 'Última busca: mais antiga' }
];

/** An unknown value in the URL is the default order. @example toMissingSort('xyz') // '' */
export function toMissingSort(raw: string | null): MissingSort {
	return MISSING_SORTS.find(({ value }) => value === raw)?.value ?? '';
}
