# Manager APIs — Frontend

React/TypeScript SPA for managing Anime RSS feeds and Mangas.

## Stack

- Vite + React 18 + TypeScript 5
- TanStack Query v5 (data fetching)
- React Router v6
- Tailwind CSS v3
- Axios
- Vitest + Testing Library

## Setup

```bash
npm install
```

Create a `.env.local` file:

```
VITE_RSS_API_URL=http://localhost:3000
VITE_MANGAS_API_URL=http://localhost:3001
```

### Server environment

The Express server (`server/`) reads its own variables at runtime, never `VITE_*`. `.env.example` lists all of them. The one for the subtitles on disk:

| Variable | Description |
|----------|-------------|
| `SONARR_SERIES_DIR` | Series folder, mounted with write access at the same path as in Sonarr's container (e.g. `/tv`). Every 30 min, for series in the English + translation mode, the `.srt` files that repeat an embedded track are deleted for good, except English and Portuguese. The series page also reads it to show the subtitle state of each episode (`.srt`, `.ass` and `.ssa`; forced ones do not count). Absent: nothing is deleted, and the page shows only the embedded subtitles |
| `ANIMESFHD_DOWNLOAD_DIR` | Turns on **Fonte dublada** (FenixFlix, with AnimesFHD in reserve) for the series in the dubbed language mode. The name is from when AnimesFHD was the only source. Folder for the temporary files (e.g. `/downloads/animesfhd`), inside a volume mounted at the same path in Sonarr's container and writable by both. Needs `SONARR_URL`, and `ffmpeg` with `ffprobe` (already in the image). Each file is checked before Sonarr sees it: type, MP4 signature, 20 MB to 3 GB, codecs, and the duration Sonarr gives the episode or the series (±25%; without either, the episode fails). The pause after a refusal and the count of the day (at most 50 videos) of each source stay in `DATA_DIR/limites-fenixflix.json` and `DATA_DIR/limites-animesfhd.json`. The Dublados tab of **Filas** shows the queue of every series. Absent: neither the section nor the tab shows |
| `ANIMESFHD_ACCESS_TOKEN` | Only if AnimesFHD gives one. How it is sent is provisional and lives in `server/animesfhd/accessToken.ts` |

The 30-min rounds only run with `SCHEDULED_ROUNDS=on`, which the Docker image sets.

## Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Production build |
| `npm run test` | Run tests (watch) |
| `npm run test -- --run` | Run tests once |
| `npm run test:visual` | Run the E2E tests: on the dev server locally, on the production bundle (`vite build` + `vite preview`) in CI |
| `npx tsc --noEmit` | Type check |

## Features

- **Anime RSS** — status overview, RSS query, torrent admin
- **Mangas** — list/add/delete mangas, plugin admin, status overview

## Análise estática (SAST)

`npm run sast` roda a mesma análise do CI, com as regras do [sast-rules](https://github.com/Pedroh1510/sast-rules). Só achado novo reprova; os antigos ficam em `.sast-baseline.json`, que só pode diminuir (`npm run sast -- --update-baseline` depois de corrigir). Falso positivo: `// nosemgrep: <regra> — <motivo>`.

## Checagens locais (hooks do git)

Os hooks ficam em `.husky/` e param na primeira falha:

| Hook | O que roda |
|------|------------|
| `pre-commit` | `lint-staged` (ESLint corrige os arquivos JS/TS staged; erro sem correção automática reprova) e gitleaks no que está staged |
| `pre-push` | `npm run typecheck`, `npm run test:run`, `npm run sast` e `npm run audit:ci`; push que só apaga branch não roda nada |

Só no CI: lint do repo inteiro, cobertura mínima dos testes, E2E, build e gitleaks em todos os commits do PR.

**Instalação:** `npm ci`. Os hooks usam o Node do `.nvmrc`: se o do `PATH` for mais antigo, procuram no [mise](https://mise.jdx.dev); sem ele, param com uma mensagem. O gitleaks vem do `PATH` ou, se faltar, do mise, que baixa a versão do `ci.yml`; sem nenhum dos dois, o commit é barrado. O `npm run sast` baixa o Opengrep sozinho.

**Quem chama os hooks** são os hooks globais do repo `workstation`, que rodam `.husky/<nome>` nos repos próprios. Não rode `npx husky` nem ponha `husky` no `prepare`: isso troca os hooks globais pelos do repo e desliga a proteção da `main`. Sem os hooks globais, rode `.husky/pre-commit` e `.husky/pre-push` à mão.

`HUSKY=0` desliga os dois hooks; o CI e o `Dockerfile` já usam.
