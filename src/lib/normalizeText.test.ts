import { describe, expect, it } from 'vitest';
import { normalizeText } from './normalizeText';

describe('normalizeText', () => {
	it('drops case and accents', () => {
		expect(normalizeText('Ação É Já')).toBe('acao e ja');
	});
});
