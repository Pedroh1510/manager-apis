import { Badge } from '../../../components/ui/Badge';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useTranslatorStatus } from '../hooks/useTranslations';
import type { TranslatorStatus } from '../services/types';

const TITLE = 'Tradutor (Ollama no PC)';
const STATE_BADGES = {
	online: <Badge variant='success'>No ar</Badge>,
	offline: <Badge variant='danger'>Fora do ar</Badge>,
	not_configured: <Badge variant='neutral'>Não configurado</Badge>
};

function TranslatorDetails({ status, hasWork }: { status: TranslatorStatus; hasWork: boolean }) {
	if (status.state === 'not_configured') return <p className='text-sm text-text-muted'>Defina TRADUTOR_URL no servidor para ver o estado</p>;
	if (status.state === 'offline') {
		return (
			<>
				{hasWork && <p className='rounded-md bg-warning-bg px-3 py-2 text-sm text-warning'>Fila parada: PC desligado ou Ollama fora</p>}
				{status.reason && <p className='break-words font-mono text-xs text-text-muted'>{status.reason}</p>}
			</>
		);
	}
	return (
		<p className={`text-sm ${status.hasModel ? 'text-text-muted' : 'text-danger'}`}>
			{`Modelo ${status.model} ${status.hasModel ? 'presente' : 'ausente'}`}
		</p>
	);
}

/**
 * Whether the PC that translates is reachable; `hasWork` turns being offline into a warning about the stuck queue.
 * @example <TranslatorCard hasWork={hasPendingWork(queue)} />
 */
export function TranslatorCard({ hasWork }: { hasWork: boolean }) {
	const { data, error } = useTranslatorStatus();
	return (
		<section aria-label={TITLE} className={`space-y-3 rounded-lg border bg-surface p-4 shadow-raised ${data?.state === 'offline' ? 'border-danger/40' : 'border-border'}`}>
			<header className='flex flex-wrap items-center justify-between gap-2'>
				<h2 className='text-sm font-semibold text-text'>{TITLE}</h2>
				{data && STATE_BADGES[data.state]}
			</header>
			{data && <TranslatorDetails status={data} hasWork={hasWork} />}
			{!data && <p className={`text-sm ${error ? 'text-danger' : 'text-text-muted'}`}>{error ? getApiErrorMessage(error) : 'Verificando…'}</p>}
		</section>
	);
}
