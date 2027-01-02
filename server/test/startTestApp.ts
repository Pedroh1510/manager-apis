import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../app.js'
import type { AnimeSeasonGateway } from '../anime/anilistGateway.js'
import type { AnimesFhd } from '../animesfhd/animesFhd.js'
import type { AnimeIdSource } from '../anime/animeIdList.js'
import { createJsonLogger } from '../logger.js'
import type { TranslatedEpisodes } from '../translatedEpisodes/translatedEpisodes.js'
import type { PendingMarks } from '../languageMode/pendingMarks.js'
import type { LingarrGateway } from '../lingarr/lingarrGateway.js'
import type { SeriesFilesGateway } from '../extractedSubtitles/seriesFilesGateway.js'
import type { SeriesFolder } from '../extractedSubtitles/subtitleFiles.js'
import type { HandledImports } from '../nothingToTranslate/handledImports.js'
import type { BlockedChaptersGateway } from '../mangas/blockedChaptersGateway.js'
import type { ImportedFilesGateway } from '../nothingToTranslate/importedFilesGateway.js'
import type { IgnoredPendencies } from '../pendencies/ignoredPendencies.js'
import type { QbittorrentGateway } from '../qbittorrent/qbittorrentGateway.js'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import type { TdarrGateway } from '../tdarr/tdarrGateway.js'
import type { Translator } from '../translations/translator.js'
import type { UploadStore } from '../uploads/uploadStore.js'
import { FakeAnimeIdSource } from './FakeAnimeIdSource.js'
import { InMemoryHandledImports } from './InMemoryHandledImports.js'
import { InMemoryIgnoredPendencies } from './InMemoryIgnoredPendencies.js'
import { FakeAnimeSeasonGateway } from './FakeAnimeSeasonGateway.js'

export const TEST_INDEX_HTML = '<!doctype html><div id="root"></div>'
export const TEST_ASSET_JS = 'console.log("app")'

export interface TestApp {
  url: string
  logLines: string[]
  close(): Promise<void>
}

/** A dist/ with index.html and one asset, like `vite build` leaves. */
function createTestDist(): string {
  const dir = mkdtempSync(join(tmpdir(), 'manager-apis-dist-'))
  mkdirSync(join(dir, 'assets'))
  writeFileSync(join(dir, 'index.html'), TEST_INDEX_HTML)
  writeFileSync(join(dir, 'assets', 'app.js'), TEST_ASSET_JS)
  return dir
}

/**
 * Boots the real app in-process on an ephemeral port.
 * @example const app = await startTestApp({ qbittorrent: new FakeQbittorrentGateway() }); await fetch(`${app.url}/api/health`)
 */
export async function startTestApp(
  gateways: { qbittorrent?: QbittorrentGateway | null; sonarr?: SonarrGateway | null; uploads?: UploadStore | null; tdarr?: TdarrGateway | null; animeSeasons?: AnimeSeasonGateway; animeIds?: AnimeIdSource; lingarr?: LingarrGateway | null; translator?: Translator | null; handledImports?: HandledImports; pendingMarks?: PendingMarks | null; translatedEpisodes?: TranslatedEpisodes | null; markRetryDelaysMs?: readonly number[]; seriesFiles?: SeriesFilesGateway | null; seriesFolder?: SeriesFolder | null; importedFiles?: ImportedFilesGateway | null; blockedChapters?: BlockedChaptersGateway | null; ignoredPendencies?: IgnoredPendencies; animesFhd?: AnimesFhd | null } = {},
): Promise<TestApp> {
  const logLines: string[] = []
  const logger = createJsonLogger((line) => logLines.push(line))
  const { qbittorrent = null, sonarr = null, uploads = null, tdarr = null, animeSeasons = new FakeAnimeSeasonGateway(), animeIds = new FakeAnimeIdSource(), lingarr = null, translator = null, handledImports = new InMemoryHandledImports(), pendingMarks = null, translatedEpisodes = null, markRetryDelaysMs = [], seriesFiles = null, seriesFolder = null, importedFiles = null, blockedChapters = null, ignoredPendencies = new InMemoryIgnoredPendencies(), animesFhd = null } = gateways
  const app = createApp({ staticDir: createTestDist(), qbittorrent, sonarr, uploads, tdarr, animeSeasons, animeIds, lingarr, translator, handledImports, pendingMarks, translatedEpisodes, markRetryDelaysMs, seriesFiles, seriesFolder, importedFiles, blockedChapters, ignoredPendencies, animesFhd, logger })
  const server: Server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening))
  })
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    logLines,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
