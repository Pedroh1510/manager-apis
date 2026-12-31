import { describe, expect, it } from 'vitest'
import { formatElapsed, formatTranslatedLines } from './formatTranslation'

describe('formatTranslation', () => {
  it('shows elapsed time by its two largest units', () => {
    const table: [number, string][] = [[0, '0 s'], [59_999, '59 s'], [125_000, '2 min 05 s'], [3_725_000, '1 h 02 min'], [-5_000, '0 s']]
    for (const [ms, text] of table) expect(formatElapsed(ms)).toBe(text)
  })

  it('counts the translated lines', () => {
    expect([0, 1, 1234].map(formatTranslatedLines)).toEqual(['0 linhas traduzidas', '1 linha traduzida', '1.234 linhas traduzidas'])
  })
})
