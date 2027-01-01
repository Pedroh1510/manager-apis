import { mangasHttp } from '../../../lib/http';

/** node-pg-migrate's result: one entry per migration file. */
export interface Migration {
	name: string;
	path: string;
	timestamp: number;
}

/** Dry run: the migrations that manager-mangas has not applied yet. */
export async function fetchPendingMigrations(): Promise<Migration[]> {
	const { data } = await mangasHttp.get<Migration[]>('/migrations');
	return data;
}
