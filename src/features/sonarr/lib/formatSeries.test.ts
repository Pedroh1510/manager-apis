import { describe, expect, it } from 'vitest';
import { episodeStateLabel, formatAge, formatBytes, formatEpisodeCode, healthTypeLabel, initialsOf, missingSubject, seasonLabel, seriesStatusLabel, formatLastSearch } from './formatSeries';

describe('formatSeries', () => {
	it('formats bytes in GB from 1 GiB and MB below', () => {
		expect(formatBytes(53687091200)).toBe('50.0 GB');
		expect(formatBytes(1610612736)).toBe('1.5 GB');
		expect(formatBytes(524288000)).toBe('500 MB');
		expect(formatBytes(0)).toBe('0 MB');
	});

	it('formats the episode code with two digits', () => {
		expect(formatEpisodeCode(1, 3)).toBe('S01E03');
		expect(formatEpisodeCode(12, 104)).toBe('S12E104');
		expect(formatEpisodeCode(0, 1)).toBe('S00E01');
	});

	it('labels series status, episode state and health type', () => {
		expect(['continuing', 'ended', 'upcoming', 'deleted'].map(seriesStatusLabel)).toEqual(['Continuando', 'Encerrada', 'Em breve', 'deleted']);
		expect((['downloaded', 'missing', 'unaired', 'tba'] as const).map(episodeStateLabel)).toEqual(['Baixado', 'Faltando', 'Não exibido', 'Sem data']);
		expect(['warning', 'error', 'notice'].map(healthTypeLabel)).toEqual(['Aviso', 'Erro', 'notice']);
	});

	it('takes the initials of the first two words', () => {
		expect(initialsOf('Ação Total')).toBe('AT');
		expect(initialsOf('The Wire')).toBe('TW');
		expect(initialsOf('Dark')).toBe('D');
	});

	it('formats release age in hours below 48 and days above', () => {
		expect(formatAge(30.5)).toBe('30h');
		expect(formatAge(47.9)).toBe('47h');
		expect(formatAge(48)).toBe('2d');
		expect(formatAge(100)).toBe('4d');
	});

	it('names a missing episode with its series', () => {
		const episode = { episodeId: 60, seriesId: 1, seriesTitle: 'The Wire', seasonNumber: 5, episodeNumber: 10, title: '-30-', airDateUtc: null, lastSearchTime: null, isWithoutRelease: false };
		expect(missingSubject(episode)).toBe('The Wire S05E10');
	});

	it('labels specials and numbered seasons', () => {
		expect(seasonLabel(0)).toBe('Especiais');
		expect(seasonLabel(2)).toBe('Temporada 2');
	});
});

describe('formatLastSearch', () => {
  const now = new Date(2027, 0, 10, 1, 0)
  it.each([
    [new Date(2027, 0, 10, 0, 30), 'buscado hoje'],
    [new Date(2027, 0, 9, 23, 30), 'buscado há 1 dia'],
    [new Date(2026, 11, 31, 12, 0), 'buscado há 10 dias'],
    // A server clock a little ahead is still today.
    [new Date(2027, 0, 10, 1, 1), 'buscado hoje'],
  ])('%s -> %s', (date, label) => {
    expect(formatLastSearch(date.toISOString(), now)).toBe(label)
  })
})
