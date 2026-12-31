import { Badge } from '../../../components/ui/Badge';
import type { SeriesTranslation } from '../services/types';

/**
 * Translation state of a series in the "Legenda EN + tradução" mode; nothing for the others.
 * @example <TranslationBadge state={translations.get(series.id)} />
 */
export function TranslationBadge({ state }: { state: SeriesTranslation | undefined }) {
	if (!state) return null;
	return state === 'translating' ? <Badge variant='warning'>Traduzindo</Badge> : <Badge variant='success'>Traduzido</Badge>;
}
