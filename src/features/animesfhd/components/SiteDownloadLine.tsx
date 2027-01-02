import { Button } from '../../../components/ui/Button';
import type { SiteDownload } from '../services/types';

const REFUSED = 'AnimesFHD recusou o download';

function describeProgress({ state, progress }: SiteDownload): string {
	if (state === 'downloading') return `AnimesFHD: baixando ${progress ?? 0}%`;
	if (state === 'converting') return 'AnimesFHD: convertendo';
	return state === 'importing' ? 'AnimesFHD: importando' : 'AnimesFHD: na fila';
}

interface SiteDownloadLineProps {
	/** e.g. `S02E01` */
	code: string;
	download: SiteDownload;
	/** Another request is on its way, or the site is blocked. */
	isRetryDisabled: boolean;
	onRetry: () => void;
}

/**
 * The AnimesFHD download of an episode under its title: the stage, or why it ended with "Tentar de novo".
 * @example <SiteDownloadLine code='S02E01' download={download} isRetryDisabled={false} onRetry={retry} />
 */
export function SiteDownloadLine({ code, download, isRetryDisabled, onRetry }: SiteDownloadLineProps) {
	const { state, message } = download;
	if (state !== 'refused' && state !== 'failed') return <p className='pb-1 text-xs text-warning'>{describeProgress(download)}</p>;
	return (
		<div className='flex flex-wrap items-center gap-x-3 gap-y-1 pb-1 text-xs text-danger'>
			<span title={message ?? undefined}>{state === 'refused' ? REFUSED : message}</span>
			<Button size='sm' aria-label={`Tentar de novo ${code}`} disabled={isRetryDisabled} onClick={onRetry}>
				Tentar de novo
			</Button>
		</div>
	);
}
