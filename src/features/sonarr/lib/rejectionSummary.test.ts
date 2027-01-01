import { describe, expect, it } from 'vitest'
import type { ReleaseSummary } from '../services/types'
import { rejectionReasonOf, summarizeSearch } from './rejectionSummary'

const IDIOMA = 'Custom Formats Legenda EN have score 0 below Series profile minimum 1'
const QUALIDADE = 'SDTV is not wanted in profile'
const TAMANHO = '90 MB is smaller than minimum allowed 120 MB (for 24min)'

const release = (rejections: string[], approved = false): ReleaseSummary => ({
  guid: rejections.join(), indexerId: 1, title: 'x', indexer: 'Nyaa', quality: 'SDTV', size: 1, seeders: 1, leechers: 0, ageHours: 1, approved, rejections,
})

describe('rejectionReasonOf', () => {
  it.each([
    [IDIOMA, 'Modo de idioma'],
    [QUALIDADE, 'qualidade'],
    [TAMANHO, 'tamanho'],
    ['9 GB is larger than maximum allowed 4 GB (for 24min)', 'tamanho'],
    ['9 GB is too big, maximum size is 4 GB', 'tamanho'],
    ['Runtime of all episodes is 0, unable to validate size until it is available', 'tamanho'],
    ['Not enough seeders: 0. Minimum seeders: 1', 'outro'],
    ['Unknown Series', 'outro'],
  ])('%s -> %s', (rejection, reason) => {
    expect(rejectionReasonOf(rejection)).toBe(reason)
  })
})

describe('summarizeSearch', () => {
  it('says when the search found nothing', () => {
    expect(summarizeSearch([])).toBe('nenhum resultado')
  })

  it('counts the refused releases by reason, the most common first and "outro" last', () => {
    const releases = [release([QUALIDADE]), release(['Unknown Series']), release(['Wrong episode']), release(['Wrong season']), release([IDIOMA]), release([IDIOMA])]
    expect(summarizeSearch(releases)).toBe('6 recusados: Modo de idioma (2), qualidade (1), outro (3)')
  })

  it('counts a release once per reason, however many messages it has', () => {
    expect(summarizeSearch([release([IDIOMA, TAMANHO, 'Wrong episode', 'Unknown Series'])])).toBe('1 recusado: Modo de idioma (1), tamanho (1), outro (1)')
  })

  it('a refusal without a message counts as "outro"', () => {
    expect(summarizeSearch([release([])])).toBe('1 recusado: outro (1)')
  })

  it('does not hide the releases Sonarr would accept', () => {
    expect(summarizeSearch([release([], true), release([QUALIDADE])])).toBe('1 aceito · 1 recusado: qualidade (1)')
    expect(summarizeSearch([release([], true), release([], true)])).toBe('2 aceitos')
  })
})
