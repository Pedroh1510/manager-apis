import { Button } from '../../../components/ui/Button';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useTranslateEpisode } from '../hooks/useSeriesSubtitles';
import { SUBTITLE_STATE_LABELS, languageNamesOf } from '../lib/subtitles';
import type { EpisodeSubtitles, PortugueseSubtitleState } from '../services/types';

const STATE_TONE: Record<PortugueseSubtitleState, string> = {
	embedded: 'text-success',
	external: 'text-success',
	translating: 'text-warning',
	queued: 'text-warning',
	failed: 'text-danger',
	none: 'text-text-muted'
};

function LanguageState({ language, state }: { language: string; state: PortugueseSubtitleState }) {
	return (
		<span>
			{`${language}: `}
			<span className={STATE_TONE[state]}>{SUBTITLE_STATE_LABELS[state]}</span>
		</span>
	);
}

interface SubtitlesLineProps {
	seriesId: number;
	/** e.g. `S01E03` */
	code: string;
	subtitles: EpisodeSubtitles;
}

/**
 * "Legendas do episódio": pt-BR, en, how many other languages, and the button that asks Lingarr for this episode.
 * @example <SubtitlesLine seriesId={1} code='S01E03' subtitles={subtitles} />
 */
export function SubtitlesLine({ seriesId, code, subtitles }: SubtitlesLineProps) {
	const { mutate, isPending, error } = useTranslateEpisode(seriesId, subtitles.episodeId);
	const { pt, en, others, canTranslate } = subtitles;
	return (
		<div role='group' aria-label={`Legendas de ${code}`} className='flex flex-wrap items-center gap-x-3 gap-y-1 pb-1 text-xs text-text-subtle'>
			<LanguageState language='pt-BR' state={pt} />
			<LanguageState language='en' state={en} />
			{others.length > 0 && <span title={languageNamesOf(others)}>{`+${others.length} ${others.length === 1 ? 'outra' : 'outras'}`}</span>}
			{canTranslate && (
				<Button size='sm' aria-label={`Traduzir ${code}`} disabled={isPending} onClick={() => mutate()}>
					{isPending ? 'Enviando…' : 'Traduzir'}
				</Button>
			)}
			{error && <span role='alert' className='text-danger'>{getApiErrorMessage(error)}</span>}
		</div>
	);
}
