import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useErrorToast } from '../../../components/ui/useErrorToast';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { TRANSLATIONS_QUERY_KEY } from '../../translations/hooks/useTranslations';
import { LANGUAGE_MODE_LABELS } from '../lib/languageMode';
import { languageModeKey, seriesSubtitlesKey } from '../lib/queryKeys';
import { fetchLanguageMode, setLanguageMode } from '../services/api';
import type { LanguageMode } from '../services/types';

/**
 * The language mode of a series and the way to change it; `savingMode` is the choice still on its way.
 * @example const { current, savingMode, changeMode } = useLanguageMode(seriesId)
 */
export function useLanguageMode(seriesId: number) {
	const queryClient = useQueryClient();
	const toast = useToast();
	const queryKey = languageModeKey(seriesId);
	const { data, error } = useQuery({ queryKey, queryFn: () => fetchLanguageMode(seriesId) });
	useErrorToast(error);

	const mutation = useMutation({
		mutationFn: (mode: LanguageMode) => setLanguageMode(seriesId, mode),
		onSuccess: (saved, mode) => {
			queryClient.setQueryData(queryKey, saved);
			toast.success(`Modo de idioma: ${LANGUAGE_MODE_LABELS[mode]}`);
			// Only the translated mode offers to translate an episode.
			void queryClient.invalidateQueries({ queryKey: seriesSubtitlesKey(seriesId) });
			// Only the translated mode has a badge.
			return queryClient.invalidateQueries({ queryKey: TRANSLATIONS_QUERY_KEY });
		},
		onError: (failure) => {
			toast.error(getApiErrorMessage(failure));
			// Sonarr may have changed before Lingarr failed, so only the server knows the real mode.
			void queryClient.invalidateQueries({ queryKey: seriesSubtitlesKey(seriesId) });
			return queryClient.invalidateQueries({ queryKey });
		}
	});

	return {
		current: data,
		hasReadError: error !== null,
		savingMode: mutation.isPending ? mutation.variables : null,
		changeMode: mutation.mutate
	};
}
