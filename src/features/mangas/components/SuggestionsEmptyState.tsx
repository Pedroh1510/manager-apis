import type { ReactNode } from 'react';

/**
 * Box shown in place of a suggestion list that is empty or failed to load.
 * @example <SuggestionsEmptyState title='Nenhuma sugestão pendente' detail='...' />
 */
export function SuggestionsEmptyState({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
	return (
		<div className='flex flex-col items-center rounded-lg border border-dashed border-border bg-surface px-6 py-14 text-center'>
			<p className='text-sm font-medium text-text'>{title}</p>
			<p className='mb-4 mt-1 max-w-sm text-xs text-text-muted'>{detail}</p>
			{children}
		</div>
	);
}
