import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Drawer } from '../../../components/ui/Drawer';
import { ErrorMessage } from '../../../components/ui/ErrorMessage';
import { LoadingSpinner } from '../../../components/ui/LoadingSpinner';
import { Table, Th } from '../../../components/ui/Table';
import { getApiErrorMessage } from '../../../lib/apiError';
import { useImportTracker } from '../hooks/useImportTracker';
import { useSeriesList } from '../hooks/useSeries';
import { applyFileChange, canImport, checkedFiles, initialSelection, toImportChoices, type ImportSelection } from '../lib/importSelection';
import { fetchImportFiles } from '../services/api';
import type { ImportCandidate, ImportFileSource } from '../services/types';
import { ImportFileRow } from './ImportFileRow';

/** What the drawer imports: a stuck download, or the upload folder. */
export interface ImportTarget {
	title: string;
	source: ImportFileSource;
	/** Preselected for files Sonarr could not tie to a series (the detail-page shortcut). */
	defaultSeriesId: number | null;
}

interface ImportFilesProps {
	target: ImportTarget;
	files: ImportCandidate[];
	/** Called right after the import starts: it goes on in the background. */
	onStarted: () => void;
}

function ImportFiles({ target, files, onStarted }: ImportFilesProps) {
	const [selection, setSelection] = useState<ImportSelection>(() => initialSelection(files, target.defaultSeriesId));
	const series = useSeriesList().data ?? [];
	const { start } = useImportTracker();
	const importChecked = () => {
		start({ title: target.title, source: target.source }, toImportChoices(selection));
		onStarted();
	};
	return (
		<div className='space-y-4'>
			<Table>
				<thead>
					<tr>
						<Th className='w-8' />
						<Th>Arquivo</Th>
						<Th>Série e episódios</Th>
					</tr>
				</thead>
				<tbody>
					{files.map((file) => (
						<ImportFileRow key={file.path} file={file} selection={selection[file.path]} series={series} onChange={(next) => setSelection((current) => ({ ...current, [file.path]: applyFileChange(current[file.path], next) }))} />
					))}
				</tbody>
			</Table>
			<Button variant='primary' className='w-full' disabled={!canImport(selection)} onClick={importChecked}>
				{`Importar (${checkedFiles(selection).length})`}
			</Button>
		</div>
	);
}

function ImportPanel({ target, onStarted }: { target: ImportTarget; onStarted: () => void }) {
	const files = useQuery({ queryKey: ['sonarr', 'import-files', target.source], queryFn: () => fetchImportFiles(target.source), gcTime: 0 });
	if (files.isPending) return <LoadingSpinner />;
	if (files.isError) return <ErrorMessage message={getApiErrorMessage(files.error)} />;
	return <ImportFiles target={target} files={files.data} onStarted={onStarted} />;
}

interface ImportDrawerProps {
	/** null keeps the drawer closed. */
	target: ImportTarget | null;
	onClose: () => void;
}

/**
 * Manual import of a stuck download or of the upload folder; closes as soon as the import starts, which `ImportTrackerProvider` then follows.
 * @example <ImportDrawer target={{ title: 'Pasta de upload', source: { source: 'upload' }, defaultSeriesId: null }} onClose={close} />
 */
export function ImportDrawer({ target, onClose }: ImportDrawerProps) {
	return (
		<Drawer open={target !== null} title={`Importar — ${target?.title ?? ''}`} onClose={onClose} size='wide'>
			{target && <ImportPanel key={JSON.stringify(target.source)} target={target} onStarted={onClose} />}
		</Drawer>
	);
}
