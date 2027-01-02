import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner';
import { PageHeader } from '../../../components/ui/PageHeader';
import { getApiErrorMessage } from '../../../lib/apiError';
import { ReleasesDrawer } from '../../sonarr/components/ReleasesDrawer';
import { IgnoredPendencies } from '../components/IgnoredPendencies';
import { PendencyGroupSection } from '../components/PendencyGroupSection';
import { PENDENCIES_QUERY_KEY, useIgnorePendency, usePendencies } from '../hooks/usePendencies';
import type { Pendency, PendencyReport } from '../services/types';

function summaryOf({ groups, count }: PendencyReport): string {
	const unavailable = groups.filter(({ state }) => state === 'unavailable').length;
	if (unavailable === 0) return count === 0 ? 'Nenhuma pendência' : `${count} para resolver`;
	// With nothing else to solve, a service that did not answer may still hide something.
	return count === 0 ? `0 para resolver, ${unavailable} ${unavailable === 1 ? 'serviço indisponível' : 'serviços indisponíveis'}` : `${count} para resolver`;
}

function PendencyGroups({ report }: { report: PendencyReport }) {
	const { setIgnored, busyKey } = useIgnorePendency();
	const queryClient = useQueryClient();
	const [chosen, setChosen] = useState<Pendency | null>(null);
	const closeReleases = () => {
		setChosen(null);
		// A release chosen there solves the pendency.
		void queryClient.invalidateQueries({ queryKey: PENDENCIES_QUERY_KEY });
	};
	return (
		<div className='space-y-3'>
			{report.groups.map((group) => (
				<PendencyGroupSection key={group.type} group={group} busyKey={busyKey} onIgnore={(key) => setIgnored(key, true)} onChooseRelease={setChosen} />
			))}
			<IgnoredPendencies items={report.groups.flatMap(({ ignored }) => ignored)} busyKey={busyKey} onUndo={(key) => setIgnored(key, false)} />
			<ReleasesDrawer
				search={chosen?.releaseSearch ? { query: { episodeId: chosen.releaseSearch.episodeId }, subject: chosen.title, translate: chosen.releaseSearch } : null}
				onClose={closeReleases}
			/>
		</div>
	);
}

/**
 * Everything that asks for an action on another screen, grouped by type.
 * @example <Route path='pendencias' element={<PendenciesPage />} />
 */
export function PendenciesPage() {
	const { data, error, isPending } = usePendencies();
	return (
		<div className='mx-auto max-w-4xl'>
			<PageHeader title='Pendências' subtitle={data && summaryOf(data)} />
			{isPending && <LoadingSpinner />}
			{error && <ErrorMessage message={getApiErrorMessage(error)} />}
			{data && <PendencyGroups report={data} />}
		</div>
	);
}
