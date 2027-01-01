import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import {
	acceptCoverSuggestion,
	dismissCoverSuggestion,
	fetchCoverSuggestions,
	fetchDismissedCoverSuggestions,
	restoreCoverSuggestion
} from '../services/api';
import type { CoverSuggestion, CoverSuggestionsResponse } from '../services/types';
import { MANGA_LIST_KEY } from './useMangas';

export const COVER_SUGGESTIONS_KEY = ['mangas', 'cover-suggestions'] as const;
/** Under the pending key, so invalidating that one refreshes both lists. */
export const DISMISSED_SUGGESTIONS_KEY = [...COVER_SUGGESTIONS_KEY, 'dismissed'] as const;

type SuggestionFilter = (suggestion: CoverSuggestion) => boolean;

/** The response without the suggestions that are gone; undefined while nothing is cached. */
function without(current: CoverSuggestionsResponse | undefined, isGone: SuggestionFilter): CoverSuggestionsResponse | undefined {
	return (
		current && {
			suggestions: current.suggestions.filter((s) => !isGone(s)),
			conflicts: current.conflicts.filter((s) => !isGone(s))
		}
	);
}

/**
 * Pending cover suggestions plus accept/dismiss; a decided suggestion leaves
 * the cached list right away instead of waiting for a refetch.
 * @example const { suggestions, accept } = useCoverSuggestions(); accept.mutate(suggestion)
 */
export function useCoverSuggestions() {
	const queryClient = useQueryClient();
	const toast = useToast();
	const drop = (isGone: SuggestionFilter) =>
		queryClient.setQueryData<CoverSuggestionsResponse>(COVER_SUGGESTIONS_KEY, (current) => without(current, isGone));
	const onError = (error: unknown) => toast.error(getApiErrorMessage(error));

	const suggestions = useQuery({ queryKey: COVER_SUGGESTIONS_KEY, queryFn: fetchCoverSuggestions });

	// Linking the connector settles every suggestion of that manga x connector.
	const accept = useMutation({
		mutationFn: (suggestion: CoverSuggestion) => acceptCoverSuggestion(suggestion.idSuggestion),
		onSuccess: (_, accepted) => {
			drop((s) => s.idManga === accepted.idManga && s.idPlugin === accepted.idPlugin);
			toast.success('Conector adicionado');
			return queryClient.invalidateQueries({ queryKey: MANGA_LIST_KEY });
		},
		onError
	});

	const dismiss = useMutation({
		mutationFn: (suggestion: CoverSuggestion) => dismissCoverSuggestion(suggestion.idSuggestion),
		onSuccess: (_, dismissed) => {
			drop((s) => s.idSuggestion === dismissed.idSuggestion);
			return queryClient.invalidateQueries({ queryKey: DISMISSED_SUGGESTIONS_KEY });
		},
		onError
	});

	return { suggestions, accept, dismiss };
}

/**
 * Dismissed suggestions plus the undo, which makes one pending again.
 * @example const { dismissed, restore } = useDismissedSuggestions(); restore.mutate(suggestion)
 */
export function useDismissedSuggestions() {
	const queryClient = useQueryClient();
	const toast = useToast();
	const dismissed = useQuery({ queryKey: DISMISSED_SUGGESTIONS_KEY, queryFn: fetchDismissedCoverSuggestions });

	const restore = useMutation({
		mutationFn: (suggestion: CoverSuggestion) => restoreCoverSuggestion(suggestion.idSuggestion),
		onSuccess: (_, restored) => {
			queryClient.setQueryData<CoverSuggestionsResponse>(DISMISSED_SUGGESTIONS_KEY, (current) =>
				without(current, (s) => s.idSuggestion === restored.idSuggestion)
			);
			toast.success('Sugestão de volta às pendentes');
		},
		onError: (error) => toast.error(getApiErrorMessage(error)),
		// Also after an error: a 409 means the list on screen is out of date.
		// Not awaited, so a slow refetch does not keep the buttons disabled; `all` reaches the closed pending tab.
		onSettled: () => {
			void queryClient.invalidateQueries({ queryKey: COVER_SUGGESTIONS_KEY, refetchType: 'all' });
		}
	});

	return { dismissed, restore };
}
