import { basename } from 'node:path'
import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import { findDownloadOfFile, type DownloadOfFile } from './downloadOfFile.js'
import { findEnglishSubtitle } from './englishSubtitle.js'
import type { HandledImport } from './handledImports.js'
import { RecycleBinOffError, type ImportedFile, type ImportedFilesGateway } from './importedFilesGateway.js'
import { findOtherRelease } from './otherRelease.js'

export type ImportVerdict =
  /** It has English, or it is no longer there. */
  | { kind: 'fine' }
  | { kind: 'keep'; reason: string; isFinal: boolean; release: string }
  | { kind: 'replace'; grabId: number; release: string }

export interface VerdictDeps {
  sonarr: SonarrGateway
  files: ImportedFilesGateway
}

const DOWNLOAD_REASONS: Record<Exclude<DownloadOfFile['kind'], 'found'>, string> = {
  unknown: 'Sem registro do download no histórico do Sonarr',
  already_failed: 'O download já foi marcado como falho',
  season_pack: 'O download trouxe outros episódios além deste',
}

/**
 * Decides without changing anything. Every doubt keeps the file, and so does any failure, which is looked at again.
 * @example await judgeImport({ sonarr, files }, file, handled) // { kind: 'keep', reason: 'Nenhum outro lançamento aprovado', ... }
 */
export async function judgeImport(deps: VerdictDeps, file: ImportedFile, handled: HandledImport[]): Promise<ImportVerdict> {
  try {
    return (await judgeSubtitle(deps.files, file)) ?? (await judgeDownload(deps, file, handled))
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    return keep(file.release, error instanceof RecycleBinOffError ? message : `Falha ao consultar o Sonarr: ${message}`, false)
  }
}

const keep = (release: string, reason: string, isFinal = true): ImportVerdict => ({ kind: 'keep', reason, isFinal, release })

/** null when English is really missing. */
async function judgeSubtitle(files: ImportedFilesGateway, { path, subtitles, release }: ImportedFile): Promise<ImportVerdict | null> {
  const english = findEnglishSubtitle(subtitles, basename(path), await files.listFolderOf(path))
  if (english === 'present') return { kind: 'fine' }
  if (english === 'unread') return keep(release, 'O Sonarr ainda não leu as legendas do arquivo', false)
  return english === 'unknown' ? keep(release, 'Tem legenda sem idioma definido') : null
}

async function judgeDownload({ sonarr, files }: VerdictDeps, file: ImportedFile, handled: HandledImport[]): Promise<ImportVerdict> {
  if (wasReplacedBefore(file, handled)) return keep(file.release, 'O episódio já foi trocado uma vez')
  if (!file.monitored) return keep(file.release, 'Série ou episódio não monitorado: o Sonarr não baixaria outro')
  const episodeIds = file.episodes.map(({ id }) => id)
  const download = findDownloadOfFile(await files.readSeriesHistory(file.seriesId), { id: file.id, path: file.path, episodeIds })
  if (download.kind !== 'found') return keep(file.release, DOWNLOAD_REASONS[download.kind])
  const release = download.release.title
  await files.assertRecycleBin()
  const other = findOtherRelease(await sonarr.listReleases({ episodeId: episodeIds[0] }), download.release)
  if (other === 'none') return keep(release, 'Nenhum outro lançamento aprovado')
  if (other === 'blocked_by_file') return keep(release, 'Há outro lançamento, mas o Sonarr o recusa enquanto este arquivo estiver no disco')
  // The search takes up to 90s, enough for another import to take the place of this file.
  return (await files.hasFile(file.id)) ? { kind: 'replace', grabId: download.grabId, release } : { kind: 'fine' }
}

/** Once per episode: a chain of releases without English would block one after the other. */
function wasReplacedBefore(file: ImportedFile, handled: HandledImport[]): boolean {
  return handled.some(({ action, fileId, episodeIds }) => action !== 'kept' && fileId !== file.id && file.episodes.some(({ id }) => episodeIds.includes(id)))
}
