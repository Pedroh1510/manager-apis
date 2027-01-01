import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { useMissingActions } from '../../sonarr/hooks/useMissingActions';
import type { SeriesDetail } from '../../sonarr/services/types';
import { NyaaNameForm } from './NyaaNameForm';
import { NyaaNameList } from './NyaaNameList';

/** Same rule as the missing screen: only the monitored ones. */
function missingEpisodeIds(series: SeriesDetail): number[] {
	return series.seasons
		.flatMap((season) => season.episodes)
		.filter((episode) => episode.monitored && episode.state === 'missing')
		.map((episode) => episode.id);
}

/** After a save: the search is offered, never sent by itself. */
function SavedNotice({ series, onSearched }: { series: SeriesDetail; onSearched: () => void }) {
	const { searchSelected, isSearchingSelected } = useMissingActions();
	const missingIds = missingEpisodeIds(series);
	if (missingIds.length === 0) return <p className='text-sm text-text'>Nome salvo. A série não tem episódio faltando.</p>;
	return (
		<div className='flex flex-wrap items-center gap-3'>
			<p className='text-sm text-text'>Nome salvo.</p>
			<Button size='sm' disabled={isSearchingSelected} onClick={() => searchSelected(missingIds, onSearched)}>
				Buscar faltantes desta série
			</Button>
		</div>
	);
}

function EditableNames({ series, tvdbId }: { series: SeriesDetail; tvdbId: number }) {
	const [hasJustSaved, setHasJustSaved] = useState(false);
	return (
		<>
			<NyaaNameList tvdbId={tvdbId} />
			<NyaaNameForm tvdbId={tvdbId} seriesTitle={series.title} onSaved={() => setHasJustSaved(true)} />
			{hasJustSaved && <SavedNotice series={series} onSearched={() => setHasJustSaved(false)} />}
		</>
	);
}

/**
 * "Nomes no Nyaa" of a series: list, add with preview, delete, and the search of the missing episodes after a save.
 * @example <NyaaNamesSection key={series.id} series={series} />
 */
export function NyaaNamesSection({ series }: { series: SeriesDetail }) {
	const { tvdbId } = series;
	return (
		<section aria-labelledby='nyaa-names-heading'>
			<Card className='space-y-3'>
				<div>
					<h2 id='nyaa-names-heading' className='text-sm font-semibold text-text'>Nomes no Nyaa</h2>
					<p className='text-xs text-text-muted'>Outros nomes com que a série aparece nos lançamentos, para o Sonarr reconhecer.</p>
				</div>
				{tvdbId ? (
					<EditableNames series={series} tvdbId={tvdbId} />
				) : (
					<p className='text-sm text-text-muted'>O Sonarr não informou o id do TheTVDB desta série, então não dá para salvar nomes.</p>
				)}
			</Card>
		</section>
	);
}
