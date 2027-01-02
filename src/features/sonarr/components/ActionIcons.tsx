import type { ReactNode } from 'react';
import { FOCUS_RING } from '../../../components/ui/focusRing';

const ICON_PROPS = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, 'aria-hidden': true } as const;

function SearchIcon() {
	return (
		<svg {...ICON_PROPS}>
			<circle cx='11' cy='11' r='7' />
			<path d='m20 20-3.5-3.5' />
		</svg>
	);
}

function InteractiveIcon() {
	return (
		<svg {...ICON_PROPS}>
			<circle cx='12' cy='8' r='4' />
			<path d='M4 21c0-4 4-6 8-6s8 2 8 6' />
		</svg>
	);
}

function TrashIcon() {
	return (
		<svg {...ICON_PROPS}>
			<path d='M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5' />
		</svg>
	);
}

interface IconButtonProps {
	label: string;
	onClick: () => void;
	disabled?: boolean;
	/** Disables the button and says why in its tooltip. */
	blockedReason?: string;
	children: ReactNode;
}

function IconButton({ label, onClick, disabled = false, blockedReason, children }: IconButtonProps) {
	return (
		<button
			type='button'
			aria-label={label}
			title={blockedReason ? `${label}: ${blockedReason}` : label}
			onClick={onClick}
			disabled={disabled || blockedReason !== undefined}
			className={`grid h-7 w-7 place-items-center rounded-md text-text-muted transition-colors hover:bg-surface-raised hover:text-text disabled:opacity-40 ${blockedReason ? 'disabled:cursor-not-allowed' : 'disabled:cursor-wait'} ${FOCUS_RING}`}
		>
			{children}
		</button>
	);
}

/**
 * Icon-only "Apagar"; it only opens the confirmation.
 * @example <DeleteAction subject='S01E03' isDisabled={false} onDelete={...} />
 */
export function DeleteAction({ subject, isDisabled, onDelete }: { subject: string; isDisabled: boolean; onDelete: () => void }) {
	return (
		<IconButton label={`Apagar ${subject}`} onClick={onDelete} disabled={isDisabled}>
			<TrashIcon />
		</IconButton>
	);
}

/**
 * "Baixar com Legenda EN + tradução": it only opens the search filtered by Legenda EN.
 * @example <TranslatedDownloadAction subject='S01E03' onOpen={...} />
 */
export function TranslatedDownloadAction({ subject, onOpen, blockedReason }: { subject: string; onOpen: () => void; blockedReason?: string }) {
	return (
		<IconButton label={`Baixar com Legenda EN + tradução ${subject}`} onClick={onOpen} blockedReason={blockedReason}>
			<span aria-hidden='true' className='font-mono text-[11px] font-semibold leading-none'>
				EN
			</span>
		</IconButton>
	);
}

/**
 * "Baixar dublado": the server asks the "Fonte dublada" for this episode.
 * @example <SiteDownloadAction subject='S02E01' onDownload={...} />
 */
export function SiteDownloadAction({ subject, onDownload, blockedReason }: { subject: string; onDownload: () => void; blockedReason?: string }) {
	return (
		<IconButton label={`Baixar dublado ${subject}`} onClick={onDownload} blockedReason={blockedReason}>
			<span aria-hidden='true' className='font-mono text-[11px] font-semibold leading-none'>
				DUB
			</span>
		</IconButton>
	);
}

interface SearchActionsProps {
	/** `S01E03` or `Temporada 1`: completes each button's accessible name. */
	subject: string;
	isSearching: boolean;
	onSearch: () => void;
	onInteractive: () => void;
	/** Disables both searches, e.g. `já está baixando`. */
	blockedReason?: string;
}

/**
 * Icon-only "Buscar" and "Busca interativa" buttons, as in Sonarr's own UI.
 * @example <SearchActions subject='S01E03' isSearching={false} onSearch={...} onInteractive={...} />
 */
export function SearchActions({ subject, isSearching, onSearch, onInteractive, blockedReason }: SearchActionsProps) {
	return (
		<span className='inline-flex gap-1'>
			<IconButton label={`Buscar ${subject}`} onClick={onSearch} disabled={isSearching} blockedReason={blockedReason}>
				<SearchIcon />
			</IconButton>
			<IconButton label={`Busca interativa ${subject}`} onClick={onInteractive} blockedReason={blockedReason}>
				<InteractiveIcon />
			</IconButton>
		</span>
	);
}
