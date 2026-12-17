import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FOCUS_RING } from './focusRing';
import { ToastContext, type ToastAction, type ToastApi, type ToastKind } from './useToast';

interface ToastItem {
	id: number;
	kind: ToastKind;
	text: string;
	action?: ToastAction;
}

// Success confirms and gets out of the way; an error waits until it was read; loading waits for its result.
const SUCCESS_DURATION_MS = 4000;
// One toast needs no bulk action.
const CLOSE_ALL_MIN_TOASTS = 2;

const closeCls = `rounded-sm text-xs text-text-muted hover:text-text ${FOCUS_RING}`;

export function ToastProvider({ children }: { children: ReactNode }) {
	const [items, setItems] = useState<ToastItem[]>([]);
	const nextId = useRef(0);

	const dismiss = useCallback((id: number) => {
		setItems((current) => current.filter((item) => item.id !== id));
	}, []);

	const push = useCallback((kind: ToastKind, text: string, action?: ToastAction) => {
		nextId.current += 1;
		const item = { id: nextId.current, kind, text, action };
		setItems((current) => [...current, item]);
		return item.id;
	}, []);

	// A toast the user already closed comes back with the result, so closing never hides how it ended.
	const update = useCallback((id: number, kind: ToastKind, text: string) => {
		setItems((current) => {
			const next = { id, kind, text };
			if (!current.some((item) => item.id === id)) return [...current, next];
			return current.map((item) => (item.id === id ? next : item));
		});
	}, []);

	const api = useMemo<ToastApi>(
		() => ({
			success: (text, action) => push('success', text, action),
			error: (text) => push('error', text),
			loading: (text) => push('loading', text),
			update,
			dismiss
		}),
		[push, update, dismiss]
	);

	return (
		<ToastContext.Provider value={api}>
			{children}
			<div data-toast-region className='pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2'>
				{items.length >= CLOSE_ALL_MIN_TOASTS && (
					<button type='button' onClick={() => setItems([])} className={`pointer-events-auto self-end ${closeCls}`}>
						Fechar todos
					</button>
				)}
				{items.map((item) => (
					<ToastMessage key={item.id} item={item} onDismiss={dismiss} />
				))}
			</div>
		</ToastContext.Provider>
	);
}

const kindClasses: Record<ToastKind, string> = {
	success: 'border-l-success',
	error: 'border-l-danger',
	loading: 'border-l-accent'
};

function ToastMessage({ item, onDismiss }: { item: ToastItem; onDismiss: (id: number) => void }) {
	useEffect(() => {
		if (item.kind !== 'success') return;
		const timer = setTimeout(() => onDismiss(item.id), SUCCESS_DURATION_MS);
		return () => clearTimeout(timer);
	}, [item, onDismiss]);

	return (
		<div
			role={item.kind === 'error' ? 'alert' : 'status'}
			className={`pointer-events-auto flex animate-toast-in items-start gap-3 rounded-md border border-l-2 border-border bg-surface px-3 py-2.5 text-sm text-text shadow-overlay ${kindClasses[item.kind]}`}
		>
			{item.kind === 'loading' && <span aria-hidden='true' className='mt-0.5 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-border border-t-accent' />}
			<p className='flex-1'>{item.text}</p>
			{item.action && <ToastLink action={item.action} />}
			<button type='button' onClick={() => onDismiss(item.id)} className={closeCls}>
				Fechar
			</button>
		</div>
	);
}

function ToastLink({ action }: { action: ToastAction }) {
	const { label, href, onFollow } = action;
	return (
		<a
			href={href}
			onClick={(event) => {
				if (!onFollow) return;
				event.preventDefault();
				onFollow(href);
			}}
			className={`rounded-sm text-xs font-medium text-accent hover:underline ${FOCUS_RING}`}
		>
			{label}
		</a>
	);
}
