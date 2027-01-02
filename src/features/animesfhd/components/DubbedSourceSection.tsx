import { Alert } from '../../../components/ui/Alert';
import { Card } from '../../../components/ui/Card';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useIsDubbedSourceOn } from '../hooks/useIsDubbedSourceOn';
import { useSeriesLink } from '../hooks/useSeriesLink';
import type { DubbedSeries } from '../hooks/useSiteDownloads';
import { DownloadControls } from './DownloadControls';
import { LinkedEntry } from './LinkedEntry';
import { LinkForm } from './LinkForm';

const NO_IMDB = 'O Sonarr não informa o id do IMDb desta série, então o FenixFlix não pode ser consultado: ela só baixa do AnimesFHD, com a ligação abaixo.';

function ReserveLink({ seriesId, seriesTitle }: { seriesId: number; seriesTitle: string }) {
	const { data: link, error, isPending } = useSeriesLink(seriesId);
	if (isPending) return <p className='text-sm text-text-muted'>Carregando ligação…</p>;
	if (link === undefined) return <ErrorMessage message={getApiErrorMessage(error)} />;
	return link ? <LinkedEntry seriesId={seriesId} link={link} /> : <LinkForm seriesId={seriesId} seriesTitle={seriesTitle} />;
}

/**
 * "Fonte dublada" of a series: downloads the missing episodes from FenixFlix, and the optional "Série no AnimesFHD" as
 * its reserve. Hidden when the server has it off or the series is not in the dubbed mode.
 * @example <DubbedSourceSection key={series.id} series={series} />
 */
export function DubbedSourceSection({ series }: { series: DubbedSeries & { title: string } }) {
	if (!useIsDubbedSourceOn(series.id)) return null;
	return (
		<section aria-labelledby='dubbed-source-heading'>
			<Card className='space-y-3'>
				<div>
					<h2 id='dubbed-source-heading' className='text-sm font-semibold text-text'>Fonte dublada</h2>
					<p className='text-xs text-text-muted'>Baixa do FenixFlix os episódios monitorados que faltam. O AnimesFHD entra só quando o FenixFlix não tem o episódio dublado.</p>
				</div>
				{series.imdbId === null && <Alert variant='warning'>{NO_IMDB}</Alert>}
				<DownloadControls series={series} />
				<div className='space-y-2 border-t border-border pt-3'>
					<h3 className='text-xs font-medium text-text-muted'>{`Série no AnimesFHD (${series.imdbId === null ? 'necessária' : 'reserva, opcional'})`}</h3>
					<ReserveLink seriesId={series.id} seriesTitle={series.title} />
				</div>
			</Card>
		</section>
	);
}
