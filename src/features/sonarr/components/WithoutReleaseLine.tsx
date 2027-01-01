import { useMutation } from '@tanstack/react-query';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { getApiErrorMessage } from '../../../lib/apiError';
import { formatLastSearch } from '../lib/formatSeries';
import { summarizeSearch } from '../lib/rejectionSummary';
import { fetchReleases } from '../services/api';

interface WithoutReleaseLineProps {
	episodeId: number;
	/** Completes the button's accessible name, e.g. `The Wire S05E10`. */
	subject: string;
	lastSearchTime: string;
}

/**
 * The "Sem lançamento" mark of an episode. "Ver por quê" runs an interactive search of the episode, which takes up to 40 s and
 * only lists: it grabs nothing.
 * @example <WithoutReleaseLine episodeId={60} subject='The Wire S05E10' lastSearchTime='2026-12-29T12:00:00Z' />
 */
export function WithoutReleaseLine({ episodeId, subject, lastSearchTime }: WithoutReleaseLineProps) {
	// A mutation, because each click is a new live search on every indexer: never cached, never retried.
	const search = useMutation({ mutationFn: () => fetchReleases({ episodeId }) });
	return (
		<div className='flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-muted'>
			<Badge variant='warning'>Sem lançamento</Badge>
			<span>{formatLastSearch(lastSearchTime, new Date())}</span>
			<Button size='sm' variant='ghost' aria-label={`Ver por quê ${subject}`} disabled={search.isPending} onClick={() => search.mutate()}>
				Ver por quê
			</Button>
			<span role='status' className={search.isError ? 'text-danger' : 'text-text'}>
				{search.isPending && 'Consultando indexers…'}
				{search.isError && getApiErrorMessage(search.error)}
				{search.isSuccess && summarizeSearch(search.data)}
			</span>
		</div>
	);
}
