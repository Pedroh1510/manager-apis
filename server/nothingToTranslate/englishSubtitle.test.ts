// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { findEnglishSubtitle } from './englishSubtitle.js'

const VIDEO = 'Chuhai Lips - S01E03 - Title [ToonsHub].mkv'
const beside = (suffix: string) => [VIDEO, `Chuhai Lips - S01E03 - Title [ToonsHub]${suffix}`]

describe('findEnglishSubtitle', () => {
  it.each([
    [['eng'], 'present'],
    [['por', 'eng'], 'present'],
    [['en-US'], 'present'],
    [[], 'absent'],
    [['por', 'spa'], 'absent'],
    [['und'], 'unknown'],
    [['por', 'und'], 'unknown'],
    [['und', 'eng'], 'present'],
    [null, 'unread'],
  ])('embedded tracks %j -> %s', (embedded, expected) => {
    expect(findEnglishSubtitle(embedded, VIDEO, [VIDEO])).toBe(expected)
  })

  it.each([
    ['.en.srt', 'present'],
    ['.eng.ass', 'present'],
    ['.en-US.sdh.srt', 'present'],
    ['.1.en.srt', 'present'],
    ['.EN.forced.SRT', 'present'],
    ['.pt-BR.srt', 'absent'],
    ['.por.forced.srt', 'absent'],
    ['.srt', 'unknown'],
    ['.sdh.srt', 'unknown'],
    ['.und.srt', 'unknown'],
    ['.fansub.srt', 'unknown'],
    ['.nfo', 'absent'],
    ['-thumb.jpg', 'absent'],
  ])('a file beside the video ending in %s -> %s', (suffix, expected) => {
    expect(findEnglishSubtitle([], VIDEO, beside(suffix))).toBe(expected)
  })

  it('an english file beside the video settles any doubt about the tracks', () => {
    expect(findEnglishSubtitle(null, VIDEO, beside('.en.srt'))).toBe('present')
    expect(findEnglishSubtitle(['und'], VIDEO, beside('.en.srt'))).toBe('present')
  })

  it('ignores the subtitle of another episode', () => {
    expect(findEnglishSubtitle([], VIDEO, [VIDEO, 'Chuhai Lips - S01E04 - Other.en.srt'])).toBe('absent')
  })

  it('a folder listing without the video itself proves nothing', () => {
    expect(findEnglishSubtitle([], VIDEO, [])).toBe('unread')
  })
})
