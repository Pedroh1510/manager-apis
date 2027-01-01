// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { findExtractedSubtitles, removableLanguages } from './extractedSubtitle.js'

const VIDEO = 'Monster Eater - S01E05 - WEBDL-1080p.mkv'
const STEM = 'Monster Eater - S01E05 - WEBDL-1080p'
const EMBEDDED = ['eng', 'chi', 'chi', 'ger', 'ind', 'may', 'tha', 'vie', 'por', 'spa']

const languagesFound = (suffixes: string[], embedded: string[] = EMBEDDED) =>
  findExtractedSubtitles(embedded, VIDEO, suffixes.map((suffix) => `${STEM}${suffix}`)).map(({ language }) => language)

describe('findExtractedSubtitles', () => {
  it.each([
    ['.th.srt', 'th'],
    ['.tha.srt', 'th'],
    ['.zh-hans.srt', 'zh'],
    ['.zh-Hant.srt', 'zh'],
    ['.zh_Hant.srt', 'zh'],
    ['.zho.srt', 'zh'],
    ['.deu.srt', 'de'],
    ['.ms.srt', 'ms'],
    ['.es-419.srt', 'es'],
    ['.VI.SRT', 'vi'],
    ['.vi.forced.srt', 'vi'],
    ['.vi.sdh.srt', 'vi'],
    ['.vi.hi.srt', 'vi'],
  ])('%s is a copy of an embedded track', (suffix, language) => {
    expect(languagesFound([suffix])).toEqual([language])
  })

  it.each(['.en.srt', '.eng.srt', '.en-US.srt', '.en.forced.srt', '.en.hi.srt', '.pt.srt', '.por.srt', '.pt-BR.srt', '.pt_br.srt', '.pt-BR.sdh.srt'])('%s is kept even when it is embedded', (suffix) => {
    expect(languagesFound([suffix])).toEqual([])
  })

  it('keeps a language that is not embedded', () => {
    expect(languagesFound(['.fr.srt', '.th.srt'], ['eng', 'tha'])).toEqual(['th'])
  })

  it.each(['.srt', '.forced.srt', '.sdh.srt', '.hi.srt', '.und.srt', '.mul.srt', '.pob.srt', '.br.srt', '.xx.srt', '.thai.srt', '.pt.br.srt', '.th.commentary.srt', '.en.th.srt', '.th.ass', '.th.srt.bak', '-th.srt'])('%s is kept: no certain language', (suffix) => {
    const sameCodes = ['hin', 'und', 'mul', 'pob', 'bre', 'sdh', 'tha']
    expect(languagesFound([suffix], sameCodes)).toEqual([])
  })

  it('keeps the subtitles of another video', () => {
    const names = ['Monster Eater - S01E06 - WEBDL-1080p.th.srt', 'Monster Eater - S01E05.th.srt', 'monster eater - s01e05 - webdl-1080p.th.srt']
    expect(findExtractedSubtitles(EMBEDDED, VIDEO, names)).toEqual([])
  })

  it('keeps everything when the tracks are unknown or have no language', () => {
    expect(findExtractedSubtitles(null, VIDEO, [`${STEM}.th.srt`])).toEqual([])
    expect(languagesFound(['.th.srt'], [])).toEqual([])
    expect(languagesFound(['.th.srt'], ['und'])).toEqual([])
  })
})

describe('removableLanguages', () => {
  it('leaves out english, portuguese and what it does not recognise', () => {
    expect([...removableLanguages(['eng', 'por', 'und', 'chi', 'chi', 'tha'])]).toEqual(['zh', 'th'])
    expect([...removableLanguages(null)]).toEqual([])
  })
})
