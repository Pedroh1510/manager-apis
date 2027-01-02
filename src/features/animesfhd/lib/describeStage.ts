import type { SiteDownload } from '../services/types';

/**
 * The stage of a download that is waiting or going on.
 * @example describeStage(download) // 'baixando 42%'
 */
export function describeStage({ state, progress }: Pick<SiteDownload, 'state' | 'progress'>): string {
	if (state === 'downloading') return `baixando ${progress ?? 0}%`;
	if (state === 'converting') return 'convertendo';
	return state === 'importing' ? 'importando' : 'na fila';
}
