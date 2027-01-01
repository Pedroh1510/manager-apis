// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { externalSubtitlesOf } from './subtitleFile.js'

const VIDEO = '/tv/Show/Season 1/Show - S01E01.mkv'
const beside = (suffix: string) => `/tv/Show/Season 1/Show - S01E01${suffix}`
const languagesOf = (...suffixes: string[]) => externalSubtitlesOf(VIDEO, suffixes.map(beside)).map(({ language }) => language)

describe('externalSubtitlesOf', () => {
  it('reads the language from the name', () => {
    expect(languagesOf('.en.srt', '.pt.srt', '.pt-BR.srt', '.por.srt', '.zh-hans.srt')).toEqual(['en', 'pt', 'pt', 'pt', 'zh'])
  })

  it('reads every format lingarr writes', () => {
    expect(languagesOf('.pt.ass', '.en.ssa', '.EN.SRT')).toEqual(['pt', 'en', 'en'])
  })

  it('accepts the hearing impaired note, but not as a language', () => {
    expect(languagesOf('.en.sdh.srt', '.en.hi.srt', '.en.cc.srt')).toEqual(['en', 'en', 'en'])
  })

  it('leaves out forced subtitles, which only cover signs', () => {
    expect(languagesOf('.pt.forced.srt', '.forced.pt.ass')).toEqual([])
  })

  it('keeps a subtitle without a known language as undetermined', () => {
    expect(languagesOf('.srt', '.legenda.srt')).toEqual(['und', 'und'])
  })

  it('leaves out other files, other episodes and other folders', () => {
    const others = [VIDEO, beside('.nfo'), beside('0.en.srt'), '/tv/Show/Season 1/Show - S01E02.en.srt', '/tv/Show/Season 2/Show - S01E01.en.srt']
    expect(externalSubtitlesOf(VIDEO, others)).toEqual([])
  })
})
