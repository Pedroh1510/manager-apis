import { describe, expect, it } from 'vitest'
import { MemoryPrefsStorage } from '../../../test/MemoryPrefsStorage'
import type { AddOptions } from '../services/types'
import { ADD_SERIES_PREFS_KEY, readAddSeriesPrefs, resolveAddSeriesDefaults, writeAddSeriesPrefs, type AddSeriesPrefs } from './addSeriesPrefs'

const saved: AddSeriesPrefs = { resolution: 'hd', languageMode: 'translated', rootFolderPath: '/anime', monitor: 'lastSeason', searchForMissingEpisodes: false }
const options: AddOptions = {
  languageProfiles: [
    { id: 1, resolution: 'any', languageMode: 'subtitled' },
    { id: 6, resolution: 'hd', languageMode: 'subtitled' },
    { id: 23, resolution: 'any', languageMode: 'dubbed' },
  ],
  rootFolders: [{ path: '/tv', freeSpace: 1 }, { path: '/anime', freeSpace: 1 }],
}

describe('add series prefs', () => {
  it('reads nothing from empty, broken or throwing storage', () => {
    expect(readAddSeriesPrefs(new MemoryPrefsStorage())).toBeNull()
    expect(readAddSeriesPrefs(new MemoryPrefsStorage({ [ADD_SERIES_PREFS_KEY]: '{oops' }))).toBeNull()
    expect(readAddSeriesPrefs(new MemoryPrefsStorage({ [ADD_SERIES_PREFS_KEY]: '{"monitor":"pilot"}' }))).toBeNull()
    expect(readAddSeriesPrefs(new MemoryPrefsStorage({ [ADD_SERIES_PREFS_KEY]: JSON.stringify({ ...saved, resolution: '4k' }) }))).toBeNull()
    expect(readAddSeriesPrefs(new MemoryPrefsStorage({ [ADD_SERIES_PREFS_KEY]: JSON.stringify({ ...saved, languageMode: 'raw' }) }))).toBeNull()
    expect(readAddSeriesPrefs(new MemoryPrefsStorage({}, true))).toBeNull()
    expect(readAddSeriesPrefs(null)).toBeNull()
  })

  it('writes what it reads back, and ignores a throwing storage', () => {
    const storage = new MemoryPrefsStorage()
    writeAddSeriesPrefs(storage, saved)
    expect(readAddSeriesPrefs(storage)).toEqual(saved)
    expect(() => writeAddSeriesPrefs(new MemoryPrefsStorage({}, true), saved)).not.toThrow()
  })

  it('keeps the saved values and falls back to the first folder', () => {
    expect(resolveAddSeriesDefaults(saved, options)).toEqual(saved)
    expect(resolveAddSeriesDefaults({ ...saved, rootFolderPath: '/x' }, options)).toEqual({ ...saved, rootFolderPath: '/tv' })
  })

  it('starts with any resolution and pt-BR subtitles', () => {
    expect(resolveAddSeriesDefaults(null, options)).toEqual({
      resolution: 'any', languageMode: 'subtitled', rootFolderPath: '/tv', monitor: 'all', searchForMissingEpisodes: true,
    })
  })

  it.each([
    ['the old "HD - 720p/1080p" profile', 6, 'hd', 'subtitled'],
    ['the old "Any" profile', 1, 'any', 'subtitled'],
    ['a profile that already had a mode', 23, 'any', 'dubbed'],
    ['a profile that is gone', 99, 'any', 'subtitled'],
  ])('converts a preference saved with %s', (_case, qualityProfileId, resolution, languageMode) => {
    const others = { rootFolderPath: '/anime', monitor: 'lastSeason', searchForMissingEpisodes: false }
    const storage = new MemoryPrefsStorage({ [ADD_SERIES_PREFS_KEY]: JSON.stringify({ qualityProfileId, ...others }) })
    expect(resolveAddSeriesDefaults(readAddSeriesPrefs(storage), options)).toEqual({ resolution, languageMode, ...others })
  })
})
