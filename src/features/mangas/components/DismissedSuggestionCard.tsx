import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/Button';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { formatDate } from '../../../lib/formatDate';
import { isConflict } from '../lib/coverSuggestions';
import { catalogCoverUrl, mangaCoverUrl } from '../services/coverUrls';
import type { CoverSuggestion, CoverSuggestionConflict } from '../services/types';
import { CompareCoversDialog } from './CompareCoversDialog';
import { MangaCover } from './MangaCover';

const COVER_SIZE = { width: 48, height: 68 } as const;
const LINK_CLASS = `rounded-sm hover:text-accent hover:underline ${FOCUS_RING}`;

interface DismissedSuggestionCardProps {
	suggestion: CoverSuggestion | CoverSuggestionConflict;
	/** Display name of a connector id. */
	pluginName: (idPlugin: string) => string;
	/** Whether a connector is known to be turned off for every manga. */
	isConnectorOff: (idPlugin: string) => boolean;
	isBusy: boolean;
	onRestore: () => void;
}

/**
 * One dismissed suggestion: manga and catalog covers side by side (they open
 * the comparison), connector, when it was dismissed and the undo.
 * @example <DismissedSuggestionCard suggestion={s} pluginName={(id) => id} isConnectorOff={() => false} isBusy={false} onRestore={...} />
 */
export function DismissedSuggestionCard({ suggestion, pluginName, isConnectorOff, isBusy, onRestore }: DismissedSuggestionCardProps) {
	const [isComparing, setIsComparing] = useState(false);
	return (
		<li data-testid='dismissed-suggestion' className='flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface p-2'>
			<button
				type='button'
				aria-label={`Comparar capas de ${suggestion.titlePlugin}`}
				onClick={() => setIsComparing(true)}
				className={`flex shrink-0 cursor-zoom-in gap-1 rounded-sm transition-opacity hover:opacity-80 ${FOCUS_RING}`}
			>
				<MangaCover src={mangaCoverUrl(suggestion.idManga)} title={suggestion.title} {...COVER_SIZE} />
				<MangaCover src={catalogCoverUrl(suggestion.idPlugin, suggestion.idMangaPlugin)} title={suggestion.titlePlugin} {...COVER_SIZE} />
			</button>
			<div className='min-w-0 flex-1 text-xs text-text-muted'>
				<Link to={`/mangas/${suggestion.idManga}`} className={`text-sm font-semibold text-text ${LINK_CLASS}`}>
					{suggestion.title}
				</Link>
				<p className='break-words text-sm text-text'>{suggestion.titlePlugin}</p>
				<p>{pluginName(suggestion.idPlugin)}</p>
				{isConflict(suggestion) && (
					<p>
						Já ligado a{' '}
						<Link to={`/mangas/${suggestion.conflictIdManga}`} className={`text-accent ${LINK_CLASS}`}>
							{suggestion.conflictTitle}
						</Link>
					</p>
				)}
			</div>
			<div className='ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-1'>
				{suggestion.decidedAt && <span className='text-xs text-text-muted'>{`Recusada em ${formatDate(suggestion.decidedAt)}`}</span>}
				<Button size='sm' disabled={isBusy} onClick={onRestore}>
					Desfazer
				</Button>
			</div>
			{isComparing && (
				<CompareCoversDialog
					suggestion={suggestion}
					pluginName={pluginName}
					isConnectorOff={isConnectorOff}
					isBusy={isBusy}
					onRestore={onRestore}
					onClose={() => setIsComparing(false)}
				/>
			)}
		</li>
	);
}
