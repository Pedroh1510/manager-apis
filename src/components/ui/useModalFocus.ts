import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';

/**
 * Keyboard behaviour of a modal while it is mounted: focus moves in and stays
 * in, Esc closes, and focus goes back to the opener on unmount.
 * @example const panelRef = useRef<HTMLDivElement>(null); useModalFocus(panelRef, onClose)
 */
export function useModalFocus(panelRef: RefObject<HTMLElement | null>, onClose: () => void) {
	// Kept in a ref so a new onClose identity does not re-run the mount effect
	// (which would steal focus back to the first control).
	const onCloseRef = useRef(onClose);
	useEffect(() => {
		onCloseRef.current = onClose;
	});

	useEffect(() => {
		const opener = document.activeElement as HTMLElement | null;
		const focusables = () => [...(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
		focusables()[0]?.focus();

		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') return onCloseRef.current();
			if (event.key !== 'Tab') return;
			const controls = focusables();
			const active = document.activeElement;
			const isOutside = active === panelRef.current || !panelRef.current?.contains(active);
			const [edge, target] = event.shiftKey ? [controls[0], controls.at(-1)] : [controls.at(-1), controls[0]];
			if (active !== edge && !isOutside) return;
			event.preventDefault();
			target?.focus();
		};
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('keydown', onKeyDown);
			opener?.focus();
		};
	}, [panelRef]);
}
