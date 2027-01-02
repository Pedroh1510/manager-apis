import { Badge } from '../../../components/ui/Badge';
import type { Pendency, PendencyGroup, PendencyType } from '../services/types';
import { PendencyRow } from './PendencyRow';

const TITLES: Record<PendencyType, string> = {
	nothing_to_translate: 'Sem legenda para traduzir',
	failed_translation: 'Falha de tradução',
	stalled_torrent: 'Torrent parado',
	transcode_error: 'Erro de transcode',
	blocked_chapter: 'Capítulo bloqueado recente'
};

interface PendencyGroupSectionProps {
	group: PendencyGroup;
	busyKey: string | null;
	onIgnore: (key: string) => void;
	/** Opens the search for another release of the episode. */
	onChooseRelease: (item: Pendency) => void;
}

function GroupState({ group }: { group: PendencyGroup }) {
	if (group.state === 'unavailable') return <Badge variant='neutral'>Indisponível</Badge>;
	if (group.items.length === 0) return <span className='text-xs text-text-muted'>Nada pendente</span>;
	return <span className='font-mono text-sm font-semibold tabular-nums text-text'>{group.items.length}</span>;
}

/**
 * One type of pendency with its count, or why it could not be read.
 * @example <PendencyGroupSection group={group} busyKey={null} onIgnore={(key) => setIgnored(key, true)} onChooseRelease={setChosen} />
 */
export function PendencyGroupSection({ group, busyKey, onIgnore, onChooseRelease }: PendencyGroupSectionProps) {
	const title = TITLES[group.type];
	return (
		<section aria-label={title} className='rounded-lg border border-border bg-surface shadow-raised'>
			<header className='flex items-center justify-between gap-4 px-4 py-3'>
				<h2 className='text-sm font-semibold text-text'>{title}</h2>
				<GroupState group={group} />
			</header>
			{group.reason && <p className='break-words border-t border-border px-4 py-2 text-xs text-text-muted'>{group.reason}</p>}
			{group.items.length > 0 && (
				<ul className='divide-y divide-border border-t border-border'>
					{group.items.map((item) => (
						<PendencyRow
							key={item.key}
							item={item}
							actionLabel='Ignorar'
							isBusy={busyKey === item.key}
							onAction={() => onIgnore(item.key)}
							onChooseRelease={item.releaseSearch && (() => onChooseRelease(item))}
						/>
					))}
				</ul>
			)}
		</section>
	);
}
