import { useState, type FormEvent } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { Input } from '../../../components/ui/Input';
import { getApiErrorMessage } from '../../../lib/apiError';
import { formatEpisodeCode } from '../../sonarr/lib/formatSeries';
import { usePreviewLink, useSaveSeriesLink, useSearchEntries } from '../hooks/useSeriesLink';
import { useSiteDownloads } from '../hooks/useSiteDownloads';
import { describeBlock } from '../lib/describeBlock';
import type { EntrySummary, EpisodeMatch, LinkPreview } from '../services/types';

/** Limit of the server. */
const MAX_SEARCH_LENGTH = 100;

const describeMatch = ({ number, episode }: EpisodeMatch) =>
	episode ? `${number} → ${formatEpisodeCode(episode.seasonNumber, episode.episodeNumber)}: ${episode.title}` : `${number} → sem episódio na série`;

function Results({ entries, isBusy, onPreview }: { entries: EntrySummary[]; isBusy: boolean; onPreview: (entryId: string) => void }) {
	if (entries.length === 0) return <p className='text-sm text-text-muted'>Nada encontrado com este nome</p>;
	return (
		<ul aria-label='Resultados no AnimesFHD' className='max-h-56 overflow-y-auto'>
			{entries.map(({ id, name, year, isDubbed }) => (
				<li key={id} className='flex items-center justify-between gap-3 border-b border-border py-1.5 text-sm last:border-b-0'>
					<span className='flex min-w-0 flex-wrap items-center gap-2 text-text'>
						<span className='break-words'>{name}</span>
						{year && <span className='text-xs text-text-muted'>{year}</span>}
						{isDubbed && <Badge variant='success'>Dublado</Badge>}
					</span>
					<Button size='sm' aria-label={`Ver prévia de ${name}`} disabled={isBusy} onClick={() => onPreview(id)}>Ver prévia</Button>
				</li>
			))}
		</ul>
	);
}

function Preview({ preview }: { preview: LinkPreview }) {
	return (
		<div className='space-y-2'>
			<p className='text-sm font-medium text-text'>{preview.name}</p>
			{!preview.isDubbed && <p className='text-sm text-warning'>Esta entrada não é dublada. O download só aceita áudio em português, então ele vai falhar.</p>}
			<ul aria-label='Prévia dos episódios' className='max-h-56 space-y-0.5 overflow-y-auto font-mono text-xs text-text-muted'>
				{preview.matches.map((match) => (
					<li key={match.number} title={match.siteTitle} className={match.episode ? 'break-words' : 'text-warning'}>{describeMatch(match)}</li>
				))}
			</ul>
		</div>
	);
}

/**
 * Finds the entry of the series, previews which episode each one becomes, then saves it.
 * @example <LinkForm seriesId={7} seriesTitle='Duke of Death' />
 */
export function LinkForm({ seriesId, seriesTitle }: { seriesId: number; seriesTitle: string }) {
	const [text, setText] = useState(seriesTitle.slice(0, MAX_SEARCH_LENGTH));
	const search = useSearchEntries(seriesId);
	const preview = usePreviewLink(seriesId);
	const save = useSaveSeriesLink(seriesId);
	const block = useSiteDownloads(seriesId).blocked.animesfhd;
	const searchBlock = block?.blocksSearch ? block : null;
	const isReading = search.isPending || preview.isPending;
	const error = search.error ?? preview.error ?? save.error;

	const submit = (event: FormEvent) => {
		event.preventDefault();
		preview.reset();
		save.reset();
		search.mutate({ text: text.trim() });
	};
	const showPreview = (entryId: string) => {
		save.reset();
		preview.mutate({ entryId });
	};
	/** What is on the screen, asked again. */
	const refresh = () => {
		save.reset();
		if (preview.data) return preview.mutate({ entryId: preview.data.entryId, refresh: true });
		if (search.variables) search.mutate({ text: search.variables.text, refresh: true });
	};

	return (
		<div className='space-y-3'>
			<form onSubmit={submit} className='flex items-end gap-2'>
				<label className='min-w-0 flex-1 space-y-1'>
					<span className='block text-xs text-text-muted'>Nome no AnimesFHD</span>
					<Input value={text} maxLength={MAX_SEARCH_LENGTH} onChange={(event) => setText(event.target.value)} />
				</label>
				<Button type='submit' disabled={!text.trim() || search.isPending || searchBlock !== null}>{search.isPending ? 'Buscando…' : 'Buscar no AnimesFHD'}</Button>
				{search.data && <Button type='button' variant='ghost' disabled={isReading || searchBlock !== null} onClick={refresh}>Atualizar</Button>}
			</form>
			{searchBlock && <Alert variant='warning'>{describeBlock('animesfhd', searchBlock)}</Alert>}
			{search.data && <Results entries={search.data} isBusy={preview.isPending || save.isPending || searchBlock !== null} onPreview={showPreview} />}
			{preview.data && (
				<>
					<Preview preview={preview.data} />
					<Button variant='primary' disabled={save.isPending} onClick={() => save.mutate(preview.data.entryId)}>{save.isPending ? 'Salvando…' : 'Salvar ligação'}</Button>
				</>
			)}
			{error && <ErrorMessage message={getApiErrorMessage(error)} />}
		</div>
	);
}
