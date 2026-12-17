import { createContext, useContext } from 'react';
import type { ImportChoice, ImportFileSource } from '../services/types';

/** Sonarr usually finishes a ManualImport in seconds; past this the screen stops waiting and points to Sonarr. */
export const IMPORT_TIMEOUT_MS = 5 * 60 * 1000;

/** What one import is about: the toast names it by `title`, the list disables its button by `source`. */
export interface ImportJob {
	title: string;
	source: ImportFileSource;
}

export interface ImportTracker {
	/** Sends the import and follows it in the background, with one toast that turns into the result. */
	start: (job: ImportJob, files: ImportChoice[]) => void;
	isImporting: (source: ImportFileSource) => boolean;
}

/**
 * One key per thing on the Importar screen: a stuck download, or the upload folder (whatever series it was parsed against).
 * @example importKey({ downloadId: 'D1' }) // 'download:D1'
 */
export function importKey(source: ImportFileSource): string {
	return 'downloadId' in source ? `download:${source.downloadId}` : 'upload';
}

export const ImportTrackerContext = createContext<ImportTracker | null>(null);

/**
 * Manual imports that outlive the drawer and the screen that started them.
 * @example const { start, isImporting } = useImportTracker()
 */
export function useImportTracker(): ImportTracker {
	const tracker = useContext(ImportTrackerContext);
	if (!tracker) throw new Error('useImportTracker must be used inside <ImportTrackerProvider>, got no provider in the tree');
	return tracker;
}
