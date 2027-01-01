import { serverHttp } from '../../../lib/http';
import type { PendencyReport } from './types';

export async function fetchPendencies(): Promise<PendencyReport> {
	const { data } = await serverHttp.get<PendencyReport>('/pendencies');
	return data;
}

/** Takes a pendency off the list and the count, or brings it back. @example await setPendencyIgnored(item.key, true) */
export async function setPendencyIgnored(key: string, ignored: boolean): Promise<void> {
	await serverHttp.put('/pendencies/ignored', { key, ignored });
}
