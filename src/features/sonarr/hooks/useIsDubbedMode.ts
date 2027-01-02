import { useQuery } from '@tanstack/react-query';
import { languageModeKey } from '../lib/queryKeys';
import { fetchLanguageMode } from '../services/api';

/**
 * Whether the language mode of the series is "Dublado"; false while it is not known. Shares the query of
 * useLanguageMode, which is the one that shows its errors.
 * @example const isDubbed = useIsDubbedMode(series.id)
 */
export function useIsDubbedMode(seriesId: number): boolean {
	const { data } = useQuery({ queryKey: languageModeKey(seriesId), queryFn: () => fetchLanguageMode(seriesId) });
	return data?.mode === 'dubbed';
}
