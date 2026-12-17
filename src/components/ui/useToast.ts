import { createContext, useContext } from 'react';

/** A link inside a toast; `onFollow` lets a page navigate in-app (the provider sits outside the router). */
export interface ToastAction {
	label: string;
	href: string;
	onFollow?: (href: string) => void;
}

export type ToastKind = 'success' | 'error' | 'loading';

/** Every method that shows a toast returns its id, for `update` and `dismiss`. */
export interface ToastApi {
	success: (text: string, action?: ToastAction) => number;
	error: (text: string) => number;
	/** Work in progress: spins and stays until updated or closed. */
	loading: (text: string) => number;
	/** Turns a toast into another kind in place; shows it again if the user had closed it. */
	update: (id: number, kind: ToastKind, text: string) => void;
	dismiss: (id: number) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

/**
 * Feedback for mutation results, shared by every screen.
 * @example const toast = useToast(); toast.success('Conectores ativados')
 */
export function useToast(): ToastApi {
	const api = useContext(ToastContext);
	if (!api) throw new Error('useToast must be used inside <ToastProvider>, got no provider in the tree');
	return api;
}
