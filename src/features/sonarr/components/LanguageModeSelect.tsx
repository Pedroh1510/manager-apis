import { Button } from '../../../components/ui/Button';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { useLanguageMode } from '../hooks/useLanguageMode';
import { LANGUAGE_MODE_OPTIONS } from '../lib/languageMode';
import type { LanguageMode } from '../services/types';

const LABEL = 'Modo de idioma';
const SELECT = `h-8 rounded-md border border-border bg-surface px-2 text-sm text-text disabled:opacity-50 ${FOCUS_RING}`;

/**
 * What the series accepts to download: pt-BR subtitles, English ones to translate, or pt-BR audio.
 * @example <LanguageModeSelect seriesId={series.id} />
 */
export function LanguageModeSelect({ seriesId }: { seriesId: number }) {
	const { current, hasReadError, savingMode, changeMode } = useLanguageMode(seriesId);
	if (!current) return hasReadError ? <p className='text-xs text-text-muted'>{`${LABEL}: desconhecido`}</p> : null;
	const { mode, warning, canRetry } = current;
	const isSaving = savingMode !== null;
	return (
		<div className='flex flex-wrap items-center gap-2'>
			<label className='flex items-center gap-2 text-xs font-medium text-text-muted'>
				<span>{LABEL}</span>
				<select
					className={SELECT}
					value={savingMode ?? mode ?? ''}
					disabled={mode === null || isSaving}
					onChange={(event) => changeMode(event.target.value as LanguageMode)}
				>
					{mode === null && <option value=''>Desconhecido</option>}
					{LANGUAGE_MODE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
				</select>
			</label>
			{warning && <span className='text-xs text-warning'>{warning}</span>}
			{mode !== null && canRetry && (
				<Button size='sm' variant='ghost' disabled={isSaving} onClick={() => changeMode(mode)}>
					Tentar de novo
				</Button>
			)}
		</div>
	);
}
