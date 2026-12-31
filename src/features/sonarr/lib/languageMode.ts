import type { LanguageMode, Resolution } from '../services/types';

export const LANGUAGE_MODE_LABELS: Record<LanguageMode, string> = {
	subtitled: 'Legenda pt-BR',
	translated: 'Legenda EN + tradução',
	dubbed: 'Dublado pt-BR'
};

export const LANGUAGE_MODE_OPTIONS = (Object.keys(LANGUAGE_MODE_LABELS) as LanguageMode[]).map((value) => ({
	value,
	label: LANGUAGE_MODE_LABELS[value]
}));

export const RESOLUTION_OPTIONS: { value: Resolution; label: string }[] = [
	{ value: 'any', label: 'Qualquer' },
	{ value: 'hd', label: 'HD 720p/1080p' }
];
