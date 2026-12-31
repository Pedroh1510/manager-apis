import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { BAND_LABEL, BAND_VARIANT, isConflict, matchScore, originLabel, scorePercent } from '../lib/coverSuggestions';
import { catalogCoverUrl } from '../services/coverUrls';
import type { CoverSuggestion, CoverSuggestionConflict } from '../services/types';
import { CompareCoversDialog } from './CompareCoversDialog';
import { MangaCover } from './MangaCover';

interface SuggestionCardProps {
	suggestion: CoverSuggestion | CoverSuggestionConflict;
	/** Display name of a connector id. */
	pluginName: (idPlugin: string) => string;
	/** Whether a connector is known to be turned off for every manga. */
	isConnectorOff: (idPlugin: string) => boolean;
	isBusy: boolean;
	onAccept?: () => void;
	onDismiss: () => void;
}

/**
 * One catalog candidate: its cover, title, connector, origin, score and
 * band, with accept (omitted for conflicts) and dismiss. The cover opens the comparison.
 * @example <SuggestionCard suggestion={s} pluginName={(id) => id} isConnectorOff={() => false} isBusy={false} onAccept={...} onDismiss={...} />
 */
export function SuggestionCard({ suggestion, pluginName, isConnectorOff, isBusy, onAccept, onDismiss }: SuggestionCardProps) {
	const [isComparing, setIsComparing] = useState(false);
	const origin = originLabel(suggestion);
	return (
		<li data-testid='suggestion' className='flex items-center gap-3 rounded-md border border-border bg-surface p-2'>
			<button
				type='button'
				aria-label={`Comparar capas de ${suggestion.titlePlugin}`}
				onClick={() => setIsComparing(true)}
				className={`shrink-0 cursor-zoom-in rounded-sm transition-opacity hover:opacity-80 ${FOCUS_RING}`}
			>
				<MangaCover
					src={catalogCoverUrl(suggestion.idPlugin, suggestion.idMangaPlugin)}
					title={suggestion.titlePlugin}
					width={48}
					height={68}
				/>
			</button>
			<div className='min-w-0 flex-1'>
				<p className='truncate text-sm font-medium text-text'>{suggestion.titlePlugin}</p>
				<p className='flex flex-wrap gap-x-1.5 text-xs text-text-muted'>
					<span>{pluginName(suggestion.idPlugin)}</span>
					{origin && (
						<>
							<span aria-hidden='true'>·</span>
							<span className='text-text'>{origin}</span>
						</>
					)}
				</p>
				{isConflict(suggestion) && (
					<p className='mt-0.5 text-xs text-text-muted'>
						Já ligado a{' '}
						<Link
							to={`/mangas/${suggestion.conflictIdManga}`}
							className={`rounded-sm text-accent hover:underline ${FOCUS_RING}`}
						>
							{suggestion.conflictTitle}
						</Link>
					</p>
				)}
			</div>
			<span className='font-mono text-sm tabular-nums text-text'>{scorePercent(matchScore(suggestion))}</span>
			<Badge variant={BAND_VARIANT[suggestion.band]}>{BAND_LABEL[suggestion.band]}</Badge>
			<div className='flex gap-1.5'>
				{onAccept && (
					<Button size='sm' variant='primary' disabled={isBusy} onClick={onAccept}>
						Aceitar
					</Button>
				)}
				<Button size='sm' variant='ghost' disabled={isBusy} onClick={onDismiss}>
					Recusar
				</Button>
			</div>
			{isComparing && (
				<CompareCoversDialog
					suggestion={suggestion}
					pluginName={pluginName}
					isConnectorOff={isConnectorOff}
					isBusy={isBusy}
					onAccept={onAccept}
					onDismiss={onDismiss}
					onClose={() => setIsComparing(false)}
				/>
			)}
		</li>
	);
}
