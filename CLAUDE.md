# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Vite (:5173) + Express server (:3002, tsx watch); Vite proxies /api
npm run build        # Type-check + Vite build (dist/) + server build (dist-server/)
npm run start        # Run the built server: SPA + /api on :3002
npm run lint         # ESLint
npm run test         # Vitest (watch mode)
npm run test:run     # Vitest (single run)
npm run coverage     # Coverage report
npm run test:visual  # Playwright, all e2e/*.spec.ts, APIs mocked (locally on the dev server, reusing :5173 or starting Vite; in CI, job "E2E", on the production bundle) -> test-results/visual
npx tsc --noEmit     # Type-check only
```

Run a single test file:

```bash
npx vitest run src/features/anime-rss/hooks/useRss.test.tsx
```

## Environment

Copy `.env.example` to `.env` and set:

```
VITE_RSS_API_URL=http://localhost:3000
VITE_MANGAS_API_URL=http://localhost:3001
```

Tests use hardcoded production URLs from `vite.config.ts` — no local `.env` needed for tests.

## Architecture

React 19 SPA with two backend APIs: **anime-rss** and **mangas**, served by its own Express server (`server/`), which also exposes `/api/*` for integrations whose credentials must stay server-side (qBittorrent, Sonarr, Tdarr, Lingarr). Integration env (`QBITTORRENT_URL`/`_USER`/`_PASS`, `SONARR_URL`/`_API_KEY`, optional `SONARR_UPLOAD_DIR`, `TDARR_URL` with optional `TDARR_API_KEY`, optional `LINGARR_URL` to mark for translation the series whose language mode is English subtitles and to show its translation queue at `/sonarr/traducoes`, optional `TRADUTOR_URL` (the Ollama that Lingarr uses) for its status on that page, optional `ANILIST_URL` for the anime seasons page, defaulting to the public AniList GraphQL endpoint, optional `ANIME_LIST_URL` and `DATA_DIR` for its AniList → TheTVDB id list, whose last good copy stays in `DATA_DIR`, `/app/data` in the image, next to the record of the "Sem legenda para traduzir" check and the list of series still to be marked in Lingarr) is runtime env of the container, never `VITE_*`. The one exception is `VITE_MANGAS_API_URL`: the build puts it in the SPA, and the server also reads it at runtime for the blocked chapters of the pendencies page. Optional `SONARR_SERIES_DIR` turns on the cleaning of the subtitles Lingarr extracts. `SONARR_UPLOAD_DIR` and `SONARR_SERIES_DIR` must be mounted at the same path in this container and in Sonarr's.

**Entry point:** `src/main.tsx` → `App.tsx` wraps everything in `QueryClientProvider` + `RouterProvider`.

**Routing (`src/router.tsx`):** All routes nested under `<Layout />`. Default `/` redirects to `/status`.

**Feature structure** (`src/features/<feature>/`):

- `services/api.ts` — raw async functions using axios instances from `src/lib/http.ts`
- `services/types.ts` — TypeScript types for API responses
- `hooks/use*.ts` — TanStack Query wrappers around service functions
- `pages/*.tsx` — page components, each with a co-located `.test.tsx`

**HTTP clients (`src/lib/http.ts`):** `rssHttp` (`VITE_RSS_API_URL`), `mangasHttp` (`VITE_MANGAS_API_URL`) and `serverHttp` (`/api`, same origin). All API calls go through one of these.

**Server (`server/`):** Express + TS, compiled by `tsconfig.server.json`. `createApp(deps)` is shared by `server/index.ts` and the tests; server tests use `// @vitest-environment node` and boot the app in-process. Errors are `{ error: string }`.

**Scheduled check (`server/nothingToTranslate/`):** every 30 min, only with `SCHEDULED_ROUNDS=on` (set by the Dockerfile; `NODE_ENV` does not say which instance may change Sonarr and Lingarr) and Sonarr configured, it looks at files imported in the last 24h by series in the English mode and replaces the ones without an English subtitle. It moves files to Sonarr's recycle bin and blocks releases, so never run it against the production Sonarr from a dev machine. The same round retries the Lingarr marks that failed when a series was added in the English mode (`server/languageMode/pendingMarkRound.ts`); only those series enter that list, because one unmarked by hand must stay unmarked.

**Extracted subtitles (`server/extractedSubtitles/`):** the same round, with `SONARR_SERIES_DIR` set, erases for good the `.srt` files beside the videos of English-mode series when the same language is embedded, never `en` or `pt`. In doubt (unknown language, unread file, link, changed video size) the file stays.

**Episode subtitles (`server/episodeSubtitles/`):** the series page shows the pt and en state of each episode with a file, from Sonarr's track list, the series folder (`SONARR_SERIES_DIR`, read when the page opens, no cache, no polling) and the Lingarr requests. "Traduzir" sends the English file to `/api/translate/file`; with English only embedded it calls Lingarr's `/api/webhook/sonarr` for that one episode, the only call of 1.5.0 that extracts it. Which files count is decided in `subtitleFile.ts` only.

**Translated episodes (`server/translatedEpisodes/`):** "Baixar com Legenda EN + tradução" opens the interactive search filtered by `[Legenda EN]` and sends `translate: { seriesId, episodeId }` to `POST /api/sonarr/releases`, which adds the episode to `DATA_DIR/episodios-com-traducao.json` (never for a series in the English mode). The same round, with Lingarr and `SONARR_SERIES_DIR`, asks Lingarr once per imported file and takes the mark off when there is a pt subtitle. The series is never marked in Lingarr: `/api/webhook/sonarr` ignores the include flag. Lingarr looks for the video by the name it copied from Sonarr, so after a replacement the round asks for a sync first. A file without English becomes a "Sem legenda para traduzir" pendency and keeps the mark.

**Pendencies (`server/pendencies/`):** `GET /api/pendencies` asks every service when `/pendencias` opens, and every 5 min for the menu counter; both share one query, so they always agree. A service that is down or off makes only its own group `unavailable`, and it does not count. Each rule is a pure function in `pendencySources.ts`. An ignored item is kept by key (type + id + current version) in `DATA_DIR/pendencias-ignoradas.json`, so it comes back when it changes. Blocked chapters cost one request per manga, so they stay in memory for 10 min.

**Nomes no Nyaa (`src/features/nyaa-names/`):** the section of the series page calls the anime-rss straight from the browser (`rssHttp`, `/adm/nyaa-names`), like the other RSS screens; nothing of it goes through `server/`. A name can only be saved after its preview. "Buscar faltantes desta série" shows up only after saving and reuses the search of the missing screen with the monitored missing episodes of the series.

**Fonte dublada (`server/animesfhd/`, `src/features/animesfhd/`):** with `ANIMESFHD_DOWNLOAD_DIR` (same path in Sonarr's container), the server downloads missing monitored episodes of series in the dubbed language mode (checked in `POST /series/:id/downloads` too, `downloadRequest.ts`), never specials: MP4 → MKV without re-encoding, audio marked `por`, manual import with the resolution measured by `ffprobe` (what the sites announce is false). Only on request, never by itself. The folder, the routes (`/api/animesfhd`) and the env keep the name of the first source.

- **Order (`dubbedSearch.ts`):** FenixFlix first (`fenixFlixCatalog.ts`), by IMDb id, season and episode of Sonarr, taking only a stream marked "🇧🇷 Dublado". AnimesFHD is the reserve: it is asked only when FenixFlix answered well and has no dubbed stream, the series has a "Série no AnimesFHD" (`DATA_DIR/series-no-animesfhd.json`) and AnimesFHD is not blocked; else the episode ends `unavailable` ("Sem dublado") with the reason. A failure of FenixFlix never reaches the reserve. A series without an IMDb id starts at AnimesFHD, whose episodes match by absolute number in a Série anime, else by order.
- **Honest client:** it must stay so for both sources: fixed `User-Agent: manager-apis/<version of package.json>`, no browser headers, Referer, cookies or any way around a refusal. Every request goes through the `SiteClient` of its source, never `openUrl` directly: 6 per minute to each addon (the next one waits), and the error and its log line carry source, step, host (never the address, which has a token), status and whether Cloudflare answered. The signed links are never kept nor logged, and the traces lose their query (`hideQuery` in `telemetry/sdk.ts`).
- **Queue (`downloadQueue.ts`):** in memory, one download at a time for the whole app, 10 s between episodes, no automatic retry. The first failed request stops what starts at that source; a failure of the reserve stays on its episode.
- **Limits (`siteLimits.ts`), apart for each source:** a refusal (403, 429, 503; also 401, 451, a Cloudflare challenge or DIRECT_ACCESS) pauses that source for every series: 1 h, 3 h, 12 h in a row (up to 10% more), or `Retry-After` when longer than 1 h; one from the AnimesFHD addon pauses its search too. Other failures do not pause. At most 50 videos per day (Brasília). They stay in `DATA_DIR/limites-fenixflix.json` and `DATA_DIR/limites-animesfhd.json`, so a deploy does not release them.
- **Cache:** searches and episode lists of AnimesFHD for 6 h in memory ("Atualizar" skips the copy); the video link never is.
- **Untrusted links and files:** `honestHttp.ts` checks scheme and address of every redirect. The file must be `video/*`, start like an MP4 and have 20 MB to 3 GB (`videoDownload.ts`, checked while it downloads), then `ffprobe` must find one h264/hevc video, a known audio codec and the duration Sonarr gives ±25% (`videoCheck.ts`), and the remux keeps only the first video and audio, without metadata or chapters. Any of these fails only that episode (`failed`, not `refused`), the queue goes on, and the temporary folder is always removed.
- **Token:** the optional `ANIMESFHD_ACCESS_TOKEN` is sent only by `accessToken.ts`, only to AnimesFHD, and never reaches a log or an answer.
- **Screen:** the Dublados tab of `/filas` (`DownloadsPanel.tsx`, hidden with the integration off) shows the queue of every series and the pause and use of the day of each source from `GET /api/animesfhd/downloads` (`downloadsOverview.ts`), which answers from memory and never asks a site; the names come from Sonarr, kept for 10 min (`seriesNames.ts`), and are null when it is down. It refreshes every 3 s only while something is going on or a source is blocked.

Tests need `ffmpeg` and `ffprobe` in the `PATH`.

**Shared UI components:** `src/components/ui/` — `StatusBadge`, `LoadingSpinner`, `ErrorMessage`, `ConfirmDialog`.

**Styling:** Tailwind CSS v3 with PostCSS.

**Testing:** Vitest + Testing Library, in two projects (`vite.config.ts`): `dom` (jsdom, `src/**/*.test.tsx`; `src/test/setup.ts` imports `@testing-library/jest-dom`) and `node` (every other `.test.ts`, without a DOM; one that needs it goes in `DOM_TS_TESTS`). Tests mock axios instances or query hooks directly.

## Rules

- ALWAYS ensure that the tests are passing
- ALWAYS ensure that the lint is clean
- ALWAYS ensure that the build is working
- Add tests that cover the new changes
- Never make changes to the main branch; always create a new branch
- Be concise in your answers, be succinct in your responses
