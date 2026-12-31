import type { ReactNode } from 'react';
import { FOCUS_RING } from './focusRing';

interface ChipProps {
	isActive: boolean;
	onClick: () => void;
	children: ReactNode;
}

/** @example <Chip isActive={onlyAnimation} onClick={toggle}>Animação/anime</Chip> */
export function Chip({ isActive, onClick, children }: ChipProps) {
	const colors = isActive ? 'border-accent bg-accent text-white' : 'border-border bg-surface text-text-muted hover:text-text';
	return (
		<button type='button' aria-pressed={isActive} onClick={onClick} className={`h-7 rounded-full border px-3 text-xs font-medium transition-colors ${FOCUS_RING} ${colors}`}>
			{children}
		</button>
	);
}

export interface ChipOption<T> {
	value: T;
	label: string;
}

interface ChipGroupProps<T> {
	name: string;
	chips: ChipOption<T>[];
	value: T;
	onChange: (value: T) => void;
}

/**
 * One choice among a few, as chips.
 * @example <ChipGroup name='Tipo' chips={[{ value: 'tv', label: 'TV' }]} value={type} onChange={setType} />
 */
export function ChipGroup<T extends string>({ name, chips, value, onChange }: ChipGroupProps<T>) {
	return (
		<div role='group' aria-label={name} className='flex flex-wrap gap-1.5'>
			{chips.map((chip) => (
				<Chip key={chip.value} isActive={chip.value === value} onClick={() => onChange(chip.value)}>
					{chip.label}
				</Chip>
			))}
		</div>
	);
}
