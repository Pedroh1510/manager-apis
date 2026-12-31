import { useId, useRef } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { useModalFocus } from '../../../components/ui/useModalFocus';
import { BAND_LABEL, BAND_VARIANT, isConflict, scorePercent } from '../lib/coverSuggestions';
import { catalogCoverUrl, mangaCoverUrl } from '../services/coverUrls';
import type { CoverSuggestion, CoverSuggestionConflict } from '../services/types';
import { MangaCover } from './MangaCover';

/** Size the mangas API serves covers in. */
const COVER_WIDTH = 300;
const COVER_HEIGHT = 420;

interface CompareCoversDialogProps {
	suggestion: CoverSuggestion | CoverSuggestionConflict;
	pluginName: string;
	isBusy: boolean;
	/** Omitted for possible duplicates, which can only be dismissed. */
	onAccept?: () => void;
	onDismiss: () => void;
	onClose: () => void;
}

/**
 * Real-size covers of a suggestion side by side (stacked on phones), so the
 * user can decide by looking. Mount it to open; deciding also closes it.
 * @example {isOpen && <CompareCoversDialog suggestion={s} pluginName='Nexus Toons' isBusy={false} onDismiss={...} onClose={...} />}
 */
export function CompareCoversDialog({ suggestion, pluginName, isBusy, onAccept, onDismiss, onClose }: CompareCoversDialogProps) {
	const titleId = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	useModalFocus(panelRef, onClose);

	const decide = (action: () => void) => () => {
		onClose();
		action();
	};
	const hasThreeCovers = isConflict(suggestion);

	return (
		<div className='fixed inset-0 z-50 flex items-center justify-center p-4'>
			<div data-testid='compare-overlay' className='absolute inset-0 animate-fade-in bg-black/60' onClick={onClose} />
			<div
				ref={panelRef}
				role='dialog'
				aria-modal='true'
				aria-labelledby={titleId}
				tabIndex={-1}
				className='relative flex max-h-full animate-fade-in flex-col rounded-lg border border-border bg-surface shadow-overlay focus:outline-none'
			>
				<header className='flex items-center gap-3 border-b border-border px-5 py-3'>
					<h2 id={titleId} className='text-sm font-semibold text-text'>
						Comparar capas
					</h2>
					<span className='font-mono text-sm tabular-nums text-text'>{scorePercent(suggestion.score)}</span>
					<Badge variant={BAND_VARIANT[suggestion.band]}>{BAND_LABEL[suggestion.band]}</Badge>
					<button
						type='button'
						onClick={onClose}
						aria-label='Fechar comparação'
						className={`ml-auto rounded-sm px-1 text-text-muted hover:text-text ${FOCUS_RING}`}
					>
						✕
					</button>
				</header>
				<div
					className={`flex flex-col items-center gap-5 overflow-y-auto p-5 ${
						hasThreeCovers ? 'lg:flex-row lg:items-start lg:gap-4' : 'md:flex-row md:items-start'
					}`}
				>
					<ComparedCover src={mangaCoverUrl(suggestion.idManga)} title={suggestion.title} origin='Mangá cadastrado' />
					<ComparedCover
						src={catalogCoverUrl(suggestion.idPlugin, suggestion.idMangaPlugin)}
						title={suggestion.titlePlugin}
						origin={pluginName}
					/>
					{hasThreeCovers && (
						<ComparedCover src={mangaCoverUrl(suggestion.conflictIdManga)} title={suggestion.conflictTitle} origin='Já ligado a' />
					)}
				</div>
				<footer className='flex justify-end gap-2 border-t border-border px-5 py-3'>
					<Button variant={onAccept ? 'ghost' : 'secondary'} disabled={isBusy} onClick={decide(onDismiss)}>
						Recusar
					</Button>
					{onAccept && (
						<Button variant='primary' disabled={isBusy} onClick={decide(onAccept)}>
							Aceitar
						</Button>
					)}
				</footer>
			</div>
		</div>
	);
}

function ComparedCover({ src, title, origin }: { src: string; title: string; origin: string }) {
	return (
		<figure className='max-w-full shrink-0' style={{ width: COVER_WIDTH }}>
			<MangaCover src={src} title={title} width={COVER_WIDTH} height={COVER_HEIGHT} fit='scale-down' className='max-w-full' />
			<figcaption className='mt-2'>
				<p className='text-xs text-text-muted'>{origin}</p>
				<p className='break-words text-sm font-medium text-text'>{title}</p>
			</figcaption>
		</figure>
	);
}
