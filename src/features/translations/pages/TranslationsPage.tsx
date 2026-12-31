import { useState } from 'react';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner';
import { PageHeader } from '../../../components/ui/PageHeader';
import { getApiErrorMessage, getApiErrorStatus } from '../../../lib/apiError';
import { RunningTranslations } from '../components/RunningTranslations';
import { TranslationCounters } from '../components/TranslationCounters';
import { TranslationTabs } from '../components/TranslationTabs';
import { TranslatorCard } from '../components/TranslatorCard';
import { hasPendingWork, useTranslationActions, useTranslationQueue } from '../hooks/useTranslations';
import type { TranslationQueue } from '../services/types';

const HTTP_SERVICE_UNAVAILABLE = 503;

function TranslationsDashboard({ queue }: { queue: TranslationQueue }) {
	const { retry, cancel, busyId } = useTranslationActions();
	const [pendingCancel, setPendingCancel] = useState<{ id: number; title: string } | null>(null);
	return (
		<>
			<TranslationCounters queue={queue} />
			<div className='grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'>
				<RunningTranslations items={queue.translating} busyId={busyId} onCancel={setPendingCancel} />
				<TranslatorCard hasWork={hasPendingWork(queue)} />
			</div>
			<TranslationTabs queue={queue} busyId={busyId} onRetry={retry} onCancel={setPendingCancel} />
			{pendingCancel && (
				<ConfirmDialog
					open
					title='Cancelar tradução?'
					message={pendingCancel.title}
					confirmLabel='Cancelar tradução'
					onCancel={() => setPendingCancel(null)}
					onConfirm={() => {
						cancel(pendingCancel.id);
						setPendingCancel(null);
					}}
				/>
			)}
		</>
	);
}

/**
 * Lingarr's translation queue as a dashboard, with the state of the PC that translates.
 * @example <Route path='sonarr/traducoes' element={<TranslationsPage />} />
 */
export function TranslationsPage() {
	const { data, error, isPending } = useTranslationQueue();
	const isNotConfigured = getApiErrorStatus(error) === HTTP_SERVICE_UNAVAILABLE;
	return (
		<div className='mx-auto max-w-6xl space-y-6'>
			<PageHeader title='Traduções' subtitle='Fila de tradução de legendas do Lingarr' />
			{isPending && <LoadingSpinner />}
			{isNotConfigured && <p className='text-sm text-text-muted'>Lingarr não configurado</p>}
			{error && !isNotConfigured && <ErrorMessage message={getApiErrorMessage(error)} />}
			{data && <TranslationsDashboard queue={data} />}
		</div>
	);
}
