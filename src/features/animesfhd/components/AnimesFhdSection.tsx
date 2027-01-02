import { Card } from '../../../components/ui/Card';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useServerConfig } from '../../server-config/hooks/useServerConfig';
import { useSeriesLink } from '../hooks/useSeriesLink';
import { LinkedEntry } from './LinkedEntry';
import { LinkForm } from './LinkForm';

function SectionBody({ seriesId, seriesTitle }: { seriesId: number; seriesTitle: string }) {
	const { data: link, error, isPending } = useSeriesLink(seriesId);
	if (isPending) return <p className='text-sm text-text-muted'>Carregando ligação…</p>;
	if (link === undefined) return <ErrorMessage message={getApiErrorMessage(error)} />;
	return link ? <LinkedEntry seriesId={seriesId} link={link} /> : <LinkForm seriesId={seriesId} seriesTitle={seriesTitle} />;
}

/**
 * "Série no AnimesFHD" of a series: find and save its entry, then download the missing episodes. Hidden when the
 * server has the integration off.
 * @example <AnimesFhdSection key={series.id} seriesId={series.id} seriesTitle={series.title} />
 */
export function AnimesFhdSection({ seriesId, seriesTitle }: { seriesId: number; seriesTitle: string }) {
	if (useServerConfig().data?.animesfhd !== true) return null;
	return (
		<section aria-labelledby='animesfhd-heading'>
			<Card className='space-y-3'>
				<div>
					<h2 id='animesfhd-heading' className='text-sm font-semibold text-text'>Série no AnimesFHD</h2>
					<p className='text-xs text-text-muted'>A entrada dublada desta série, de onde o manager-apis baixa os episódios que faltam.</p>
				</div>
				<SectionBody seriesId={seriesId} seriesTitle={seriesTitle} />
			</Card>
		</section>
	);
}
