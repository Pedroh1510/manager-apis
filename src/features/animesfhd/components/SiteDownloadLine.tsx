import { Button } from '../../../components/ui/Button';
import { isInProgress } from '../hooks/useSiteDownloads';
import { describeStage } from '../lib/describeStage';
import { SOURCE_NAMES } from '../lib/sources';
import type { SiteDownload } from '../services/types';

interface SiteDownloadLineProps {
	/** e.g. `S02E01` */
	code: string;
	download: SiteDownload;
	/** Another request is on its way, or the source is blocked. */
	isRetryDisabled: boolean;
	onRetry: () => void;
}

function describeEnd({ state, message, source }: SiteDownload): string | null {
	if (state === 'refused') return `${SOURCE_NAMES[source]} recusou o download`;
	return state === 'unavailable' ? `Sem dublado: ${message}` : message;
}

/**
 * The dubbed download of an episode under its title: the source and the stage, or why it ended with "Tentar de novo".
 * @example <SiteDownloadLine code='S02E01' download={download} isRetryDisabled={false} onRetry={retry} />
 */
export function SiteDownloadLine({ code, download, isRetryDisabled, onRetry }: SiteDownloadLineProps) {
	const { state, message, source } = download;
	if (isInProgress(download)) return <p className='pb-1 text-xs text-warning'>{`${SOURCE_NAMES[source]}: ${describeStage(download)}`}</p>;
	return (
		<div className={`flex flex-wrap items-center gap-x-3 gap-y-1 pb-1 text-xs ${state === 'unavailable' ? 'text-text-muted' : 'text-danger'}`}>
			<span title={message ?? undefined}>{describeEnd(download)}</span>
			<Button size='sm' aria-label={`Tentar de novo ${code}`} disabled={isRetryDisabled} onClick={onRetry}>
				Tentar de novo
			</Button>
		</div>
	);
}
