import { describe, expect, it } from 'vitest';
import { getApiErrorMessage } from './apiError';

describe('getApiErrorMessage', () => {
	it('prefers the message over the HTTP reason the anime-rss sends beside it', () => {
		const conflict = { response: { data: { statusCode: 409, error: 'Conflict', message: 'Name "Fu" already exists' } }, message: 'x' }
		const invalid = { response: { data: { statusCode: 400, error: 'Bad Request', message: ['a', 'b'] } }, message: 'x' }
		expect(getApiErrorMessage(conflict)).toBe('Name "Fu" already exists')
		expect(getApiErrorMessage(invalid)).toBe('a; b')
	})

	it('reads the error field the server answers with', () => {
		const error = { isAxiosError: true, response: { status: 502, data: { error: 'qBittorrent indisponível' } } };
		expect(getApiErrorMessage(error)).toBe('qBittorrent indisponível');
	});

	it('still reads the message field of the other APIs', () => {
		expect(getApiErrorMessage({ response: { data: { message: 'Manga 1 not found' } } })).toBe('Manga 1 not found');
	});
});
