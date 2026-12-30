# Backlog

Itens levantados no pente fino de 2026-12-30. Mais urgente primeiro.

## Bugs

### Apagar temporada dá timeout na tela
- **Sintoma:** em 2026-12-29, apagar temporada de *Wistoria* T2, *The Villainess…* T1 e *FROM* T4 mostrou "Sonarr indisponível… timeout"; o Sonarr terminou 10 a 18 minutos depois (episódios ficaram sem arquivo e desmonitorados).
- **Causa:** a Lixeira do Sonarr (`/downloads/lixeira-sonarr`) fica em outro bind mount que `/tv`; mover entre montagens vira cópia + exclusão (~1–2 min por arquivo).
- **Correção:** levar a Lixeira para dentro de `/tv` (ex.: `/tv/.lixeira`), depois de conferir que o Sonarr não lista a pasta como série. Avaliar também: timeout maior ou resposta assíncrona para exclusões em lote.

## Dependências
- PRs do Dependabot abertos: #74 (`minimatch`, corrige alerta médio), #70, #63, #62, #61, #60, #55 (node 25).

## Falsos positivos (registrado para não reabrir)
- CodeQL `js/path-injection` em `server/uploads/uploadStore.ts` (8 alertas): o nome passa por `parseUploadName`, que bloqueia `/`, `\`, `..` e nomes iniciados por ponto.
- CodeQL `js/missing-rate-limiting` em `server/app.ts:65`: app só na rede interna.
