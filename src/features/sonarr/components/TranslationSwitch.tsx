import { Toggle } from '../../../components/ui/Toggle';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { useSeriesTranslation } from '../hooks/useSeriesTranslation';

const LABEL = 'Traduzir pt-BR';

/**
 * Turns the automatic pt-BR subtitles of one series on or off; shown only with LINGARR_URL set.
 * @example <TranslationSwitch seriesId={series.id} />
 */
export function TranslationSwitch({ seriesId }: { seriesId: number }) {
	if (useServerConfig().data?.lingarr !== true) return null;
	return <LoadedTranslationSwitch seriesId={seriesId} />;
}

function LoadedTranslationSwitch({ seriesId }: { seriesId: number }) {
	const { translation, hasReadError, setEnabled, isSaving } = useSeriesTranslation(seriesId);
	if (!translation) return hasReadError ? <p className='text-xs text-text-muted'>{`${LABEL}: estado desconhecido`}</p> : null;
	const isUnavailable = translation.state === 'unavailable';
	return (
		<div className='flex flex-wrap items-center gap-2'>
			<Toggle checked={translation.state === 'on'} onChange={setEnabled} label={LABEL} disabled={isUnavailable || isSaving} showLabel />
			{isUnavailable && <span className='text-xs text-text-subtle'>{translation.message}</span>}
		</div>
	);
}
