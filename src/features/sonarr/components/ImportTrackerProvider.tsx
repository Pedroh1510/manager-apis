import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from '../../../components/ui/useToast';
import { getApiErrorMessage } from '../../../lib/apiError';
import { IMPORT_TIMEOUT_MS, ImportTrackerContext, importKey, type ImportJob, type ImportTracker } from '../hooks/useImportTracker';
import { UPLOADS_QUERY_KEY } from '../lib/queryKeys';
import { fetchCommandState, startManualImport } from '../services/api';
import type { CommandStatus, ImportChoice } from '../services/types';

/** How often a running import asks Sonarr for its command state. */
export const COMMAND_POLL_MS = 2000;

const TIMEOUT_MESSAGE = 'Sonarr não terminou a importação em 5 min, confira no Sonarr';

function progressText(job: ImportJob, fileCount: number): string {
	return `Importando ${fileCount} ${fileCount === 1 ? 'arquivo' : 'arquivos'} — ${job.title}`;
}

/**
 * Follows manual imports at app level (above the router), so leaving the screen keeps the result; F5 drops it.
 * @example <ToastProvider><ImportTrackerProvider><RouterProvider router={router} /></ImportTrackerProvider></ToastProvider>
 */
export function ImportTrackerProvider({ children }: { children: ReactNode }) {
	const toast = useToast();
	const queryClient = useQueryClient();
	const [activeKeys, setActiveKeys] = useState<ReadonlySet<string>>(() => new Set());
	const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
	const isMounted = useRef(true);

	useEffect(() => {
		isMounted.current = true;
		const pending = timers.current;
		return () => {
			isMounted.current = false;
			for (const timer of pending) clearTimeout(timer);
			pending.clear();
		};
	}, []);

	const setActive = useCallback((key: string, isActive: boolean) => {
		setActiveKeys((current) => {
			const next = new Set(current);
			if (isActive) next.add(key);
			else next.delete(key);
			return next;
		});
	}, []);

	const start = useCallback(
		(job: ImportJob, files: ImportChoice[]) => {
			const key = importKey(job.source);
			const toastId = toast.loading(progressText(job, files.length));
			const deadline = Date.now() + IMPORT_TIMEOUT_MS;
			setActive(key, true);

			const end = (kind: 'success' | 'error', text: string) => {
				if (!isMounted.current) return;
				setActive(key, false);
				toast.update(toastId, kind, text);
			};
			const finish = (status: CommandStatus) => {
				if (status.state === 'failed') return end('error', status.message ?? 'Importação falhou no Sonarr');
				end('success', status.message ?? 'Importação concluída');
				void queryClient.invalidateQueries({ queryKey: ['sonarr', 'import-queue'] });
				void queryClient.invalidateQueries({ queryKey: UPLOADS_QUERY_KEY });
			};
			const onPending = (commandId: number) => {
				if (Date.now() >= deadline) return end('error', TIMEOUT_MESSAGE);
				scheduleCheck(commandId);
			};
			const scheduleCheck = (commandId: number) => {
				if (!isMounted.current) return;
				const timer = setTimeout(() => {
					timers.current.delete(timer);
					fetchCommandState(commandId)
						.then((status) => (status.state === 'pending' ? onPending(commandId) : finish(status)))
						.catch((error: unknown) => end('error', getApiErrorMessage(error)));
				}, COMMAND_POLL_MS);
				timers.current.add(timer);
			};

			startManualImport(job.source, files)
				.then(scheduleCheck)
				.catch((error: unknown) => end('error', getApiErrorMessage(error)));
		},
		[toast, queryClient, setActive]
	);

	const tracker = useMemo<ImportTracker>(
		() => ({ start, isImporting: (source) => activeKeys.has(importKey(source)) }),
		[start, activeKeys]
	);

	return <ImportTrackerContext.Provider value={tracker}>{children}</ImportTrackerContext.Provider>;
}
