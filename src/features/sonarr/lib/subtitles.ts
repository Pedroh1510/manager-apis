import type { EnglishSubtitleState, PortugueseSubtitleState, SeriesSubtitles, SubtitleSummary } from '../services/types';

/** ISO 639 for a subtitle that does not say its language. */
const UNDETERMINED = 'und';

export const SUBTITLE_STATE_LABELS: Record<PortugueseSubtitleState | EnglishSubtitleState, string> = {
	embedded: 'Embutida',
	external: 'Externa',
	translating: 'Traduzindo',
	queued: 'Na fila',
	failed: 'Falhou',
	none: 'Nenhuma'
};

/**
 * The episodes whose file has no pt-BR subtitle, neither on its way. Empty when something was not read, since one may be there.
 * @example episodesWithoutPortuguese(subtitles).has(episode.id)
 */
export function episodesWithoutPortuguese(subtitles: SeriesSubtitles | undefined): ReadonlySet<number> {
	if (!subtitles || subtitles.warnings.length > 0) return new Set();
	return new Set(subtitles.episodes.filter(({ pt }) => pt === 'none').map(({ episodeId }) => episodeId));
}

const languageNames = new Intl.DisplayNames(['pt-BR'], { type: 'language' });

/** @example languageNamesOf(['es', 'fr']) // 'espanhol, francês' */
export function languageNamesOf(codes: string[]): string {
	return codes.map((code) => (code === UNDETERMINED ? 'idioma não informado' : languageNames.of(code))).join(', ');
}

/** @example summaryLabel({ withPortuguese: 3, total: 12, nothingToTranslate: 1 }) // 'pt-BR em 3/12 episódios · 1 sem legenda para traduzir' */
export function summaryLabel({ withPortuguese, total, nothingToTranslate }: SubtitleSummary): string {
	const portuguese = `pt-BR em ${withPortuguese}/${total} episódios`;
	return nothingToTranslate === null ? portuguese : `${portuguese} · ${nothingToTranslate} sem legenda para traduzir`;
}
