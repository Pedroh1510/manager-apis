import { Button } from '../../../components/ui/Button';
import { TablePlaceholder } from '../../../components/ui/TablePlaceholder';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useDismissedSuggestions } from '../hooks/useCoverSuggestions';
import { latestDismissedFirst } from '../lib/coverSuggestions';
import { DismissedSuggestionCard } from './DismissedSuggestionCard';
import { SuggestionsEmptyState } from './SuggestionsEmptyState';

interface DismissedSuggestionsProps {
	/** Display name of a connector id. */
	pluginName: (idPlugin: string) => string;
	/** Whether a connector is known to be turned off for every manga. */
	isConnectorOff: (idPlugin: string) => boolean;
}

/**
 * Every dismissed suggestion, the latest first, each with its undo.
 * @example <DismissedSuggestions pluginName={(id) => id} isConnectorOff={() => false} />
 */
export function DismissedSuggestions({ pluginName, isConnectorOff }: DismissedSuggestionsProps) {
	const { dismissed: query, restore } = useDismissedSuggestions();
	if (query.isLoading) return <TablePlaceholder />;
	if (query.isError) {
		return (
			<SuggestionsEmptyState title='Não foi possível carregar as sugestões recusadas' detail={getApiErrorMessage(query.error)}>
				<Button onClick={() => query.refetch()}>Tentar de novo</Button>
			</SuggestionsEmptyState>
		);
	}
	const items = query.data ? latestDismissedFirst(query.data) : [];
	if (!items.length) {
		return <SuggestionsEmptyState title='Nenhuma sugestão recusada' detail='As sugestões que você recusar ficam aqui e podem ser desfeitas.' />;
	}
	return (
		<ul className='space-y-2'>
			{items.map((suggestion) => (
				<DismissedSuggestionCard
					key={suggestion.idSuggestion}
					suggestion={suggestion}
					pluginName={pluginName}
					isConnectorOff={isConnectorOff}
					isBusy={restore.isPending}
					onRestore={() => restore.mutate(suggestion)}
				/>
			))}
		</ul>
	);
}
