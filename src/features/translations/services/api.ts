import { serverHttp } from '../../../lib/http';
import type { SeriesTranslationState, TranslationQueue, TranslatorStatus } from './types';

export async function fetchTranslationQueue(): Promise<TranslationQueue> {
	const { data } = await serverHttp.get<TranslationQueue>('/translations');
	return data;
}

export async function fetchTranslatorStatus(): Promise<TranslatorStatus> {
	const { data } = await serverHttp.get<TranslatorStatus>('/translations/translator');
	return data;
}

export async function fetchSeriesTranslations(): Promise<SeriesTranslationState[]> {
	const { data } = await serverHttp.get<SeriesTranslationState[]>('/translations/series');
	return data;
}

/** Lingarr queues the same subtitle again. */
export async function retryTranslation(id: number): Promise<void> {
	await serverHttp.post(`/translations/${id}/retry`);
}

export async function cancelTranslation(id: number): Promise<void> {
	await serverHttp.post(`/translations/${id}/cancel`);
}
