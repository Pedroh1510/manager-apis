import { useEffect, useState } from 'react';

/**
 * The value once it stops changing for `delayMs`; the first one comes right away.
 * @example const settledName = useDebouncedValue(name, 300)
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
	const [settled, setSettled] = useState(value);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(value), delayMs);
		return () => clearTimeout(timer);
	}, [value, delayMs]);
	return settled;
}
