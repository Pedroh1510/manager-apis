import type { ReactNode } from 'react';

/**
 * The list inside a tab, or why it is empty.
 * @example <RowList emptyText='Nada na fila'>{rows}</RowList>
 */
export function RowList({ emptyText, children }: { emptyText: string; children: ReactNode[] }) {
	if (children.length === 0) return <p className='px-4 py-6 text-center text-sm text-text-muted'>{emptyText}</p>;
	return <ul className='divide-y divide-border'>{children}</ul>;
}
