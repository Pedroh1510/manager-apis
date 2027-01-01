import { useId, useRef, useState } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { FOCUS_RING } from '../../../components/ui/focusRing';
import { useModalFocus } from '../../../components/ui/useModalFocus';
import {
	BAND_LABEL,
	BAND_VARIANT,
	coverReferenceOf,
	isConflict,
	matchScore,
	scorePercent,
	titlePairOf,
	type CoverReference
} from '../lib/coverSuggestions';
import { catalogCoverUrl, mangaCoverUrl } from '../services/coverUrls';
import type { CoverSuggestion, CoverSuggestionConflict } from '../services/types';
import { MangaCover } from './MangaCover';

/** Size the mangas API serves covers in. */
const COVER_WIDTH = 300;
const COVER_HEIGHT = 420;

interface CompareCoversDialogProps {
	suggestion: CoverSuggestion | CoverSuggestionConflict;
	/** Display name of a connector id. */
	pluginName: (idPlugin: string) => string;
	/** Whether a connector is known to be turned off for every manga. */
	isConnectorOff: (idPlugin: string) => boolean;
	isBusy: boolean;
	/** Omitted for possible duplicates, which can only be dismissed. */
	onAccept?: () => void;
	/** Omitted for dismissed suggestions, which can only be restored. */
	onDismiss?: () => void;
	/** Given only for dismissed suggestions. */
	onRestore?: () => void;
	onClose: () => void;
}

/**
 * Real-size covers of a suggestion side by side (stacked on phones), so the
 * user can decide by looking: the registered cover that matched, the catalog
 * item and, for possible duplicates, the manga it is linked to. Mount it to open; deciding also closes it.
 * @example {isOpen && <CompareCoversDialog suggestion={s} pluginName={(id) => id} isConnectorOff={() => false} isBusy={false} onDismiss={...} onClose={...} />}
 */
export function CompareCoversDialog({
	suggestion,
	pluginName,
	isConnectorOff,
	isBusy,
	onAccept,
	onDismiss,
	onRestore,
	onClose
}: CompareCoversDialogProps) {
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
					<span className='font-mono text-sm tabular-nums text-text'>{scorePercent(matchScore(suggestion))}</span>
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
				<div className='overflow-y-auto p-5'>
					<div
						className={`flex flex-col items-center gap-5 ${
							hasThreeCovers ? 'lg:flex-row lg:items-start lg:gap-4' : 'md:flex-row md:items-start'
						}`}
					>
						<ReferenceCover suggestion={suggestion} pluginName={pluginName} isConnectorOff={isConnectorOff} />
						<ComparedCover
							src={catalogCoverUrl(suggestion.idPlugin, suggestion.idMangaPlugin)}
							title={suggestion.titlePlugin}
							origin={pluginName(suggestion.idPlugin)}
						/>
						{hasThreeCovers && (
							<ComparedCover src={mangaCoverUrl(suggestion.conflictIdManga)} title={suggestion.conflictTitle} origin='Já ligado a' />
						)}
					</div>
					<ComparedTitles suggestion={suggestion} />
				</div>
				<footer className='flex justify-end gap-2 border-t border-border px-5 py-3'>
					{onDismiss && (
						<Button variant={onAccept ? 'ghost' : 'secondary'} disabled={isBusy} onClick={decide(onDismiss)}>
							Recusar
						</Button>
					)}
					{onRestore && (
						<Button variant='secondary' disabled={isBusy} onClick={decide(onRestore)}>
							Desfazer
						</Button>
					)}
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

type ReferenceCoverProps = Pick<CompareCoversDialogProps, 'suggestion' | 'pluginName' | 'isConnectorOff'>;

/** The cover that matched; when it fails, the manga's own cover with a warning that it is not the reference. */
function ReferenceCover({ suggestion, pluginName, isConnectorOff }: ReferenceCoverProps) {
	const [hasLinkCoverFailed, setHasLinkCoverFailed] = useState(false);
	const reference = coverReferenceOf(suggestion);
	if (reference.kind === 'link' && !hasLinkCoverFailed) {
		return (
			<ComparedCover
				key='link'
				src={catalogCoverUrl(reference.idPlugin, reference.idMangaPlugin)}
				title={suggestion.title}
				origin={`Capa do ${pluginName(reference.idPlugin)}`}
				onFail={() => setHasLinkCoverFailed(true)}
			/>
		);
	}
	return (
		// Keyed apart from the link cover: MangaCover remembers that its image failed.
		<ComparedCover
			key='manga'
			src={mangaCoverUrl(suggestion.idManga)}
			title={suggestion.title}
			origin='Capa do mangá'
			warning={mangaCoverWarning(reference, isConnectorOff)}
		/>
	);
}

/** Why the manga cover stands in for the matched one; undefined when it is the reference itself. */
function mangaCoverWarning(reference: CoverReference, isConnectorOff: (idPlugin: string) => boolean): string | undefined {
	if (reference.kind === 'manga') return undefined;
	if (reference.kind === 'unregistered') return 'Referência não registrada';
	return isConnectorOff(reference.idPlugin) ? 'capa do conector desligado não disponível' : 'capa de referência não disponível';
}

/** The pair of titles behind the title similarity; nothing when not recorded. */
function ComparedTitles({ suggestion }: { suggestion: CoverSuggestion }) {
	const headingId = useId();
	const pair = titlePairOf(suggestion);
	if (!pair) return null;
	return (
		// w-0 + min-w-full: long titles wrap instead of widening the dialog.
		<section aria-labelledby={headingId} className='mt-5 w-0 min-w-full border-t border-border pt-4'>
			<div className='flex items-baseline gap-3'>
				<h3 id={headingId} className='text-xs font-semibold text-text'>
					Títulos comparados
				</h3>
				{suggestion.titleSimilarity != null && (
					<span className='font-mono text-xs tabular-nums text-text'>{scorePercent(suggestion.titleSimilarity)}</span>
				)}
			</div>
			<dl className='mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm'>
				<dt className='text-text-muted'>Referência</dt>
				<dd className='break-words text-text'>{pair.reference}</dd>
				<dt className='text-text-muted'>Catálogo</dt>
				<dd className='break-words text-text'>{pair.matched}</dd>
			</dl>
		</section>
	);
}

interface ComparedCoverProps {
	src: string;
	title: string;
	origin: string;
	warning?: string;
	onFail?: () => void;
}

function ComparedCover({ src, title, origin, warning, onFail }: ComparedCoverProps) {
	return (
		<figure className='max-w-full shrink-0' style={{ width: COVER_WIDTH }}>
			<MangaCover
				src={src}
				title={title}
				width={COVER_WIDTH}
				height={COVER_HEIGHT}
				fit='scale-down'
				className='max-w-full'
				onFail={onFail}
			/>
			<figcaption className='mt-2'>
				<p className='text-xs text-text-muted'>{origin}</p>
				<p className='break-words text-sm font-medium text-text'>{title}</p>
				{warning && <p className='mt-0.5 text-xs text-warning'>{warning}</p>}
			</figcaption>
		</figure>
	);
}
