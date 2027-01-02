import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { formatDateTime } from '../../../lib/formatDate';
import type { Pendency } from '../services/types';

interface PendencyRowProps {
	item: Pendency;
	/** `Ignorar` or `Desfazer` */
	actionLabel: string;
	isBusy: boolean;
	onAction: () => void;
	/** Opens the search for another release; only for items with `releaseSearch`. */
	onChooseRelease?: () => void;
}

/**
 * One pendency: the title leads to the screen where it is solved.
 * @example <PendencyRow item={item} actionLabel='Ignorar' isBusy={false} onAction={() => setIgnored(item.key, true)} />
 */
export function PendencyRow({ item, actionLabel, isBusy, onAction, onChooseRelease }: PendencyRowProps) {
	return (
		<li className='flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2'>
			<div className='flex min-w-0 max-w-full flex-1 basis-64 flex-col'>
				<Link to={item.href} title={item.title} className={`w-fit max-w-full truncate rounded-sm text-sm font-medium text-text hover:text-accent hover:underline ${FOCUS_RING}`}>
					{item.title}
				</Link>
				{item.detail && <span className='break-words text-xs text-text-muted'>{item.detail}</span>}
			</div>
			<div className='flex shrink-0 items-center gap-3'>
				{item.date && <span className='font-mono text-xs text-text-muted'>{formatDateTime(item.date)}</span>}
				{onChooseRelease && (
					<Button size='sm' aria-label={`Escolher outro lançamento: ${item.title}`} onClick={onChooseRelease}>
						Escolher outro lançamento
					</Button>
				)}
				<Button size='sm' variant='ghost' disabled={isBusy} aria-label={`${actionLabel}: ${item.title}`} onClick={onAction}>
					{actionLabel}
				</Button>
			</div>
		</li>
	);
}
