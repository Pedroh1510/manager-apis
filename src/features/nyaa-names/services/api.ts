import { rssHttp } from '../../../lib/http';
import type { NyaaName, NyaaNameInput, NyaaNamePreview } from './types';

export async function fetchNyaaNames(tvdbId: number): Promise<NyaaName[]> {
	const { data } = await rssHttp.get<NyaaName[]>('/adm/nyaa-names', { params: { tvdbId } });
	return data;
}

/** Saves nothing; zero releases is a normal answer. */
export async function previewNyaaName(name: string): Promise<NyaaNamePreview> {
	const { data } = await rssHttp.get<NyaaNamePreview>('/adm/nyaa-names/preview', { params: { name } });
	return data;
}

/** 409 when the name already exists, in this series or in another one. */
export async function createNyaaName(input: NyaaNameInput): Promise<NyaaName> {
	const { data } = await rssHttp.post<NyaaName>('/adm/nyaa-names', input);
	return data;
}

export async function deleteNyaaName(id: number): Promise<void> {
	await rssHttp.delete(`/adm/nyaa-names/${id}`);
}
