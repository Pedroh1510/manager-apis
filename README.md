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

The Express server (`server/`) reads its own variables at runtime, never `VITE_*`. `.env.example` lists all of them. The one for cleaning the subtitles Lingarr extracts:

| Variable | Description |
|----------|-------------|
| `SONARR_SERIES_DIR` | Series folder, mounted with write access at the same path as in Sonarr's container (e.g. `/tv`). Every 30 min, for series in the English + translation mode, the `.srt` files that repeat an embedded track are deleted for good, except English and Portuguese. Absent: nothing is deleted |

The 30-min rounds only run with `SCHEDULED_ROUNDS=on`, which the Docker image sets.

## Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start dev server |
| `npm run build` | Production build |
| `npm run test` | Run tests (watch) |
| `npm run test -- --run` | Run tests once |
| `npx tsc --noEmit` | Type check |

## Features

- **Anime RSS** — status overview, RSS query, torrent admin
- **Mangas** — list/add/delete mangas, plugin admin, status overview

## Análise estática (SAST)

`npm run sast` roda a mesma análise do CI, com as regras do [sast-rules](https://github.com/Pedroh1510/sast-rules). Só achado novo reprova; os antigos ficam em `.sast-baseline.json`, que só pode diminuir (`npm run sast -- --update-baseline` depois de corrigir). Falso positivo: `// nosemgrep: <regra> — <motivo>`.
