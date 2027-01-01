import { getApiErrorMessage } from '../../../lib/apiError';
import { useSeriesSubtitles } from '../hooks/useSeriesSubtitles';
import { summaryLabel } from '../lib/subtitles';
import type { SeriesDetail } from '../services/types';

/**
 * How much of the series has pt-BR subtitles, and what could not be read.
 * @example <SubtitleSummaryLine series={series} />
 */
export function SubtitleSummaryLine({ series }: { series: SeriesDetail }) {
	const { data, error } = useSeriesSubtitles(series);
	if (error) return <p className='text-xs text-warning'>{`Legendas não lidas: ${getApiErrorMessage(error)}`}</p>;
	if (!data) return null;
	return (
		<div className='space-y-1 text-xs'>
			<p className='text-text-muted'>{summaryLabel(data.summary)}</p>
			{data.warnings.map((warning) => (
				<p key={warning} className='text-warning'>{warning}</p>
			))}
		</div>
	);
}
