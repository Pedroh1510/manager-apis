import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { TablePlaceholder } from '../../../components/ui/TablePlaceholder';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useCoverSuggestions } from '../hooks/useCoverSuggestions';
import { groupByManga } from '../lib/coverSuggestions';
import { mangaCoverUrl } from '../services/coverUrls';
import type { CoverSuggestion } from '../services/types';
import { MangaCover } from './MangaCover';
import { SuggestionCard } from './SuggestionCard';
import { SuggestionsEmptyState } from './SuggestionsEmptyState';

interface PendingSuggestionsProps {
	/** Display name of a connector id. */
	pluginName: (idPlugin: string) => string;
	/** Whether a connector is known to be turned off for every manga. */
	isConnectorOff: (idPlugin: string) => boolean;
}

/**
 * Suggestions waiting for a decision, by manga, then the possible duplicates.
 * @example <PendingSuggestions pluginName={(id) => id} isConnectorOff={() => false} />
 */
export function PendingSuggestions({ pluginName, isConnectorOff }: PendingSuggestionsProps) {
	const { suggestions: query, accept, dismiss } = useCoverSuggestions();
	if (query.isLoading) return <TablePlaceholder />;
	if (query.isError) {
		return (
			<SuggestionsEmptyState title='Não foi possível carregar as sugestões' detail={getApiErrorMessage(query.error)}>
				<Button onClick={() => query.refetch()}>Tentar de novo</Button>
			</SuggestionsEmptyState>
		);
	}
	const { suggestions = [], conflicts = [] } = query.data ?? {};
	if (!suggestions.length && !conflicts.length) {
		return <SuggestionsEmptyState title='Nenhuma sugestão pendente' detail='Novas sugestões aparecem depois de cada atualização dos catálogos.' />;
	}
	const isBusy = accept.isPending || dismiss.isPending;
	return (
		<div className='space-y-6'>
			{groupByManga(suggestions).map(([idManga, group]) => (
				<MangaGroup key={idManga} manga={group[0]}>
					{group.map((suggestion) => (
						<SuggestionCard
							key={suggestion.idSuggestion}
							suggestion={suggestion}
							pluginName={pluginName}
							isConnectorOff={isConnectorOff}
							isBusy={isBusy}
							onAccept={() => accept.mutate(suggestion)}
							onDismiss={() => dismiss.mutate(suggestion)}
						/>
					))}
				</MangaGroup>
			))}
			{conflicts.length > 0 && (
				<section aria-labelledby='duplicates-heading'>
					<h2 id='duplicates-heading' className='mb-2 text-sm font-semibold text-text'>
						Possíveis duplicatas
					</h2>
					<ul className='space-y-2'>
						{conflicts.map((conflict) => (
							<SuggestionCard
								key={conflict.idSuggestion}
								suggestion={conflict}
								pluginName={pluginName}
								isConnectorOff={isConnectorOff}
								isBusy={isBusy}
								onDismiss={() => dismiss.mutate(conflict)}
							/>
						))}
					</ul>
				</section>
			)}
		</div>
	);
}

function MangaGroup({ manga, children }: { manga: CoverSuggestion; children: ReactNode }) {
	return (
		<section data-testid='suggestion-group' className='flex gap-4'>
			<MangaCover src={mangaCoverUrl(manga.idManga)} title={manga.title} width={96} height={136} />
			<div className='min-w-0 flex-1'>
				<Link
					to={`/mangas/${manga.idManga}`}
					className={`rounded-sm text-sm font-semibold text-text hover:text-accent hover:underline ${FOCUS_RING}`}
				>
					{manga.title}
				</Link>
				<ul className='mt-2 space-y-2'>{children}</ul>
			</div>
		</section>
	);
}
