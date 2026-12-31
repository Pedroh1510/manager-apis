import { describe, expect, it } from 'vitest'
import { suggestSeriesType } from './seriesType'

describe('suggestSeriesType', () => {
  it('suggests anime for what the server marks as animation', () => {
    expect(suggestSeriesType({ isAnimation: true })).toBe('anime')
    expect(suggestSeriesType({ isAnimation: false })).toBe('standard')
  })
})
