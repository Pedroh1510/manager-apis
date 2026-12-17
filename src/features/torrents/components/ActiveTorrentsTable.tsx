import { Table, Td, Th } from '../../../components/ui/Table';
import { formatAddedAt, formatAge, formatEta, formatProgress, formatSpeed } from '../lib/formatTorrent';
import type { ActiveTorrent } from '../services/types';

interface ActiveTorrentsTableProps {
	torrents: ActiveTorrent[];
	/** When the list was fetched (ms); ages count from it, so each 5 s refetch keeps them current. */
	now: number;
}

/**
 * Downloading torrents in the order the server sorted them (shortest ETA first), with how long ago each was added.
 * @example <ActiveTorrentsTable torrents={data.active} now={dataUpdatedAt} />
 */
export function ActiveTorrentsTable({ torrents, now }: ActiveTorrentsTableProps) {
	if (torrents.length === 0) {
		return <p className='py-8 text-center text-sm text-text-muted'>Nenhum torrent baixando</p>;
	}
	return (
		<Table>
			<thead>
				<tr>
					<Th>Nome</Th>
					<Th>Progresso</Th>
					<Th>Velocidade</Th>
					<Th>ETA</Th>
					<Th>Categoria</Th>
					<Th>Adicionado</Th>
				</tr>
			</thead>
			<tbody>
				{torrents.map((torrent) => (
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
