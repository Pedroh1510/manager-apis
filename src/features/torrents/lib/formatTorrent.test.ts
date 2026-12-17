import { describe, expect, it } from 'vitest';
import { formatAddedAt, formatAge, formatEta, formatProgress, formatSpeed } from './formatTorrent';

describe('formatTorrent', () => {
	it('formats eta by range', () => {
		expect(formatEta(5400)).toBe('1h 30min');
		expect(formatEta(3600)).toBe('1h 0min');
		expect(formatEta(125)).toBe('2min');
		expect(formatEta(59)).toBe('59s');
		expect(formatEta(null)).toBe('—');
	});

	it('formats speed in MB/s from 1 MiB/s and KB/s below', () => {
		expect(formatSpeed(1048576)).toBe('1.0 MB/s');
		expect(formatSpeed(2621440)).toBe('2.5 MB/s');
		expect(formatSpeed(1048575)).toBe('1024 KB/s');
		expect(formatSpeed(51200)).toBe('50 KB/s');
	});

	it('formats progress as a whole percentage', () => {
		expect(formatProgress(0.456)).toBe('46%');
		expect(formatProgress(1)).toBe('100%');
	});

	it('formats the age of an added torrent relative to now', () => {
		const now = Date.UTC(2026, 11, 16, 12, 0, 0);
		const ago = (seconds: number) => now / 1000 - seconds;
		expect(formatAge(ago(30), now)).toBe('agora');
		expect(formatAge(ago(60), now)).toBe('há 1 min');
		expect(formatAge(ago(3 * 60 + 59), now)).toBe('há 3 min');
		expect(formatAge(ago(3 * 3600), now)).toBe('há 3 h');
		expect(formatAge(ago(23 * 3600 + 3599), now)).toBe('há 23 h');
		expect(formatAge(ago(24 * 3600), now)).toBe('há 1 dia');
		expect(formatAge(ago(2 * 24 * 3600 + 5), now)).toBe('há 2 dias');
		expect(formatAge(ago(-120), now)).toBe('agora');
	});

	it('formats the absolute added date in local time', () => {
		const addedOn = new Date(2026, 11, 16, 14, 32).getTime() / 1000;
		expect(formatAddedAt(addedOn)).toBe('16/12/2026 14:32');
	});
});
