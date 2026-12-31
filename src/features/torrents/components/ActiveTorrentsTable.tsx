import { Table, Td } from '../../../components/ui/Table';
import { formatAddedAt, formatAge, formatEta, formatProgress, formatSpeed } from '../lib/formatTorrent';
import { arrangeTorrents, type TorrentsView } from '../lib/arrangeTorrents';
import { TORRENT_COLUMNS, type TorrentColumn } from '../lib/torrentColumns';
import type { ActiveTorrent } from '../services/types';
import { SortableTh } from './SortableTh';

interface ActiveTorrentsTableProps {
	torrents: ActiveTorrent[];
	/** When the list was fetched (ms); ages count from it, so each 5 s refetch keeps them current. */
	now: number;
	view: TorrentsView;
	onSort: (column: TorrentColumn) => void;
}

function EmptyMessage({ text }: { text: string }) {
	return <p className='py-8 text-center text-sm text-text-muted'>{text}</p>;
}

/**
 * Downloading torrents filtered and sorted by `view`, with how long ago each was added; the headers change the sort.
 * @example <ActiveTorrentsTable torrents={data.active} now={dataUpdatedAt} view={view} onSort={sortBy} />
 */
export function ActiveTorrentsTable({ torrents, now, view, onSort }: ActiveTorrentsTableProps) {
	if (torrents.length === 0) return <EmptyMessage text='Nenhum torrent baixando' />;
	const visible = arrangeTorrents(torrents, view);
	if (visible.length === 0) return <EmptyMessage text='Nenhum torrent baixando com esse nome' />;
	return (
		<Table>
			<thead>
				<tr>
					{TORRENT_COLUMNS.map((column) => (
						<SortableTh
							key={column.sort}
							label={column.label}
							direction={column.sort === view.sort ? view.direction : undefined}
							onSort={() => onSort(column)}
						/>
					))}
				</tr>
			</thead>
			<tbody>
				{visible.map((torrent) => (
					<tr key={torrent.hash}>
						<Td className='max-w-md truncate'>{torrent.name}</Td>
						<Td className='font-mono'>{formatProgress(torrent.progress)}</Td>
						<Td className='font-mono'>{formatSpeed(torrent.downloadSpeed)}</Td>
						<Td className='font-mono'>{formatEta(torrent.etaSeconds)}</Td>
						<Td>{torrent.category || '—'}</Td>
						<Td className='whitespace-nowrap text-text-muted'>
							<span title={formatAddedAt(torrent.addedOn)}>{formatAge(torrent.addedOn, now)}</span>
						</Td>
					</tr>
				))}
			</tbody>
		</Table>
	);
}
