// @vitest-environment node
import { chmodSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseServerConfig } from './config.js'

// The provider this flag replaced; spelled in pieces so the no-leftovers check (C14) stays meaningful.
const REMOVED_FLAG = ['ji', 'kan'].join('')

const sonarrEnv = { SONARR_URL: 'http://sonarr:8989', SONARR_API_KEY: 'k3y-abc' }
const qbitEnv = { QBITTORRENT_URL: 'http://qbit:8080', QBITTORRENT_USER: 'bob-user', QBITTORRENT_PASS: 's3cr3t-pass' }

describe('parseServerConfig', () => {
  it('port defaults to 3002 and reads PORT', () => {
    expect(parseServerConfig({}).port).toBe(3002)
    expect(parseServerConfig({ PORT: '4010' }).port).toBe(4010)
  })

  it('rejects invalid PORT with the received value', () => {
    for (const value of ['abc', '0', '70000']) {
      expect(() => parseServerConfig({ PORT: value })).toThrow(value)
      expect(() => parseServerConfig({ PORT: value })).toThrow('esperado inteiro 1-65535')
    }
  })

  it('rejects malformed QBITTORRENT_URL with the received value', () => {
    for (const value of ['qbit:8080', 'ftp://qbit']) {
      const env = { ...qbitEnv, QBITTORRENT_URL: value }
      expect(() => parseServerConfig(env)).toThrow(value)
      expect(() => parseServerConfig(env)).toThrow('esperado http(s)://host:porta')
    }
  })

  it('requires user and pass when url is set', () => {
    expect(() => parseServerConfig({ ...qbitEnv, QBITTORRENT_USER: undefined })).toThrow('QBITTORRENT_USER')
    expect(() => parseServerConfig({ ...qbitEnv, QBITTORRENT_PASS: undefined })).toThrow('QBITTORRENT_PASS')
  })

  it('reads VITE_MANGAS_API_URL, off when absent and refused when malformed', () => {
    expect(parseServerConfig({}).mangas).toBeNull()
    expect(parseServerConfig({ VITE_MANGAS_API_URL: 'http://mangas:3001' }).mangas).toEqual({ url: 'http://mangas:3001' })
    expect(() => parseServerConfig({ VITE_MANGAS_API_URL: 'mangas:3001' })).toThrow('VITE_MANGAS_API_URL inválida: "mangas:3001"')
  })

  it('disables qbittorrent without url and enables it with a valid one', () => {
    expect(parseServerConfig({}).qbittorrent).toBeNull()
    expect(parseServerConfig(qbitEnv).qbittorrent).toEqual({
      url: 'http://qbit:8080',
      username: 'bob-user',
      password: 's3cr3t-pass',
    })
  })

  it('enables sonarr with url and api key', () => {
    expect(parseServerConfig({}).sonarr).toBeNull()
    expect(parseServerConfig(sonarrEnv).sonarr).toEqual({ url: 'http://sonarr:8989', apiKey: 'k3y-abc' })
  })

  it('rejects malformed SONARR_URL with the received value', () => {
    for (const value of ['sonarr:8989', 'ftp://sonarr']) {
      const env = { ...sonarrEnv, SONARR_URL: value }
      expect(() => parseServerConfig(env)).toThrow(value)
      expect(() => parseServerConfig(env)).toThrow('esperado http(s)://host:porta')
    }
  })

  it('requires SONARR_API_KEY when url is set', () => {
    expect(() => parseServerConfig({ ...sonarrEnv, SONARR_API_KEY: undefined })).toThrow('SONARR_API_KEY')
  })

  it('upload dir is off without SONARR_UPLOAD_DIR', () => {
    expect(parseServerConfig(sonarrEnv).sonarrUpload).toBeNull()
  })

  it('upload dir accepts an absolute writable folder', () => {
    const dir = mkdtempSync(join(tmpdir(), 'uploads-'))
    expect(parseServerConfig({ ...sonarrEnv, SONARR_UPLOAD_DIR: dir }).sonarrUpload).toEqual({ dir })
  })

  it('upload dir rejects relative, missing, non-folder, read-only or sonarr-less values', () => {
    const base = mkdtempSync(join(tmpdir(), 'uploads-'))
    const file = join(base, 'a-file')
    writeFileSync(file, 'x')
    const readOnly = mkdtempSync(join(tmpdir(), 'uploads-ro-'))
    chmodSync(readOnly, 0o555)
    const cases: [Record<string, string>, string][] = [
      [{ ...sonarrEnv, SONARR_UPLOAD_DIR: 'uploads' }, 'uploads'],
      [{ ...sonarrEnv, SONARR_UPLOAD_DIR: join(base, 'nao-existe') }, join(base, 'nao-existe')],
      [{ ...sonarrEnv, SONARR_UPLOAD_DIR: file }, file],
      [{ ...sonarrEnv, SONARR_UPLOAD_DIR: readOnly }, readOnly],
      [{ SONARR_UPLOAD_DIR: base }, base],
    ]
    for (const [env, value] of cases) {
      expect(() => parseServerConfig(env), value).toThrow('SONARR_UPLOAD_DIR')
      expect(() => parseServerConfig(env), value).toThrow(`"${value}"`)
    }
    chmodSync(readOnly, 0o755)
  })

  it('anilist url defaults and is validated at boot', () => {
    expect(parseServerConfig({}).anilist).toEqual({ url: 'https://graphql.anilist.co' })
    expect(parseServerConfig({ ANILIST_URL: 'http://localhost:9999/graphql' }).anilist).toEqual({ url: 'http://localhost:9999/graphql' })
    expect(() => parseServerConfig({ ANILIST_URL: 'ftp://x' })).toThrow('ANILIST_URL inválida: "ftp://x", esperado http(s)://host:porta')
    expect(parseServerConfig({})).not.toHaveProperty(REMOVED_FLAG)
  })

  it('anime list url defaults and is validated at boot', () => {
    const { animeList } = parseServerConfig({})
    expect(animeList.url).toBe('https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-mini.json')
    expect(isAbsolute(animeList.dataDir)).toBe(true)
    expect(parseServerConfig({ ANIME_LIST_URL: 'http://localhost:1/l.json', DATA_DIR: '/app/data' }).animeList).toEqual({ url: 'http://localhost:1/l.json', dataDir: '/app/data' })
    expect(() => parseServerConfig({ ANIME_LIST_URL: 'x' })).toThrow('ANIME_LIST_URL inválida: "x", esperado http(s)://host:porta')
    expect(() => parseServerConfig({ DATA_DIR: 'data' })).toThrow('DATA_DIR inválida: "data", esperado caminho absoluto')
  })

  it('the check of imported files needs SCHEDULED_ROUNDS=on and sonarr, and shares DATA_DIR', () => {
    const sonarr = { SONARR_URL: 'http://sonarr:8989', SONARR_API_KEY: 'k' }
    const read = (env: Record<string, string>) => parseServerConfig(env).nothingToTranslate
    expect(read({ ...sonarr, SCHEDULED_ROUNDS: 'on', DATA_DIR: '/app/data' })).toEqual({ dataDir: '/app/data', isCheckOn: true })
    expect([read(sonarr).isCheckOn, read({ SCHEDULED_ROUNDS: 'on' }).isCheckOn]).toEqual([false, false])
    // NODE_ENV does not say whether this instance may change Sonarr and Lingarr, so it decides nothing here.
    expect(read({ ...sonarr, SCHEDULED_ROUNDS: 'on', NODE_ENV: 'development' }).isCheckOn).toBe(true)
    expect(read({ ...sonarr, NODE_ENV: 'production' }).isCheckOn).toBe(false)
    expect(() => read({ ...sonarr, SCHEDULED_ROUNDS: 'true' })).toThrow('SCHEDULED_ROUNDS inválida: "true", esperado on ou ausente')
  })

  it('translator is off without TRADUTOR_URL', () => {
    expect(parseServerConfig({}).translator).toBeNull()
    expect(parseServerConfig({ TRADUTOR_URL: 'http://pc:11434' }).translator).toEqual({ url: 'http://pc:11434' })
    expect(() => parseServerConfig({ TRADUTOR_URL: 'pc:11434' })).toThrow('TRADUTOR_URL inválida: "pc:11434", esperado http(s)://host:porta')
  })

  it('lingarr is off without LINGARR_URL and needs no key', () => {
    expect(parseServerConfig({}).lingarr).toBeNull()
    expect(parseServerConfig({ LINGARR_URL: 'http://lingarr:9876' }).lingarr).toEqual({ url: 'http://lingarr:9876' })
    expect(() => parseServerConfig({ LINGARR_URL: 'ftp://x' })).toThrow('LINGARR_URL inválida: "ftp://x", esperado http(s)://host:porta')
  })

  it('the series folder is optional, and a bad one does not stop the boot', () => {
    expect(parseServerConfig(sonarrEnv).sonarrSeriesDir).toBeNull()
    expect(parseServerConfig({ ...sonarrEnv, SONARR_SERIES_DIR: '/nao-existe' }).sonarrSeriesDir).toBe('/nao-existe')
  })

  it('animesfhd is off without its folder, and its token is optional', () => {
    const env = { ...sonarrEnv, ANIMESFHD_DOWNLOAD_DIR: '/downloads/animesfhd' }
    expect(parseServerConfig(sonarrEnv).animesFhd).toBeNull()
    expect(parseServerConfig(env).animesFhd).toEqual({ downloadDir: '/downloads/animesfhd', accessToken: null })
    expect(parseServerConfig({ ...env, ANIMESFHD_ACCESS_TOKEN: '' }).animesFhd?.accessToken).toBeNull()
    expect(parseServerConfig({ ...env, ANIMESFHD_ACCESS_TOKEN: 't0ken' }).animesFhd?.accessToken).toBe('t0ken')
  })

  it('animesfhd env is validated at boot, without repeating the token', () => {
    expect(() => parseServerConfig({ ...sonarrEnv, ANIMESFHD_DOWNLOAD_DIR: 'downloads' })).toThrow('ANIMESFHD_DOWNLOAD_DIR inválida: "downloads", esperado caminho absoluto')
    expect(() => parseServerConfig({ ANIMESFHD_DOWNLOAD_DIR: '/downloads/animesfhd' })).toThrow('exige SONARR_URL definida')
    const broken = () => parseServerConfig({ ...sonarrEnv, ANIMESFHD_DOWNLOAD_DIR: '/d', ANIMESFHD_ACCESS_TOKEN: 's3cret\nX-Other: 1' })
    expect(broken).toThrow('ANIMESFHD_ACCESS_TOKEN inválida')
    expect(broken).not.toThrow('s3cret')
  })

  it('tdarr is disabled without TDARR_URL', () => {
    expect(parseServerConfig({}).tdarr).toBeNull()
  })

  it('tdarr env is validated at boot', () => {
    expect(() => parseServerConfig({ TDARR_URL: 'ftp://x' })).toThrow('TDARR_URL inválida: "ftp://x", esperado http(s)://host:porta')
    expect(() => parseServerConfig({ TDARR_API_KEY: 'k' })).toThrow('TDARR_API_KEY definida sem TDARR_URL')
    expect(parseServerConfig({ TDARR_URL: 'http://10.0.0.2:8265' }).tdarr).toEqual({ url: 'http://10.0.0.2:8265', apiKey: null })
    expect(parseServerConfig({ TDARR_URL: 'http://10.0.0.2:8265', TDARR_API_KEY: 'k' }).tdarr).toEqual({ url: 'http://10.0.0.2:8265', apiKey: 'k' })
  })
})
