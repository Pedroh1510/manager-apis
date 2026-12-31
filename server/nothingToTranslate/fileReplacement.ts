import type { SonarrGateway } from '../sonarr/sonarrGateway.js'
import type { HandledImport } from './handledImports.js'
import type { ImportedFilesGateway } from './importedFilesGateway.js'

type Outcome = Pick<HandledImport, 'action' | 'reason' | 'isFinal'>
type Replacement = Pick<HandledImport, 'fileId' | 'seriesId' | 'episodeIds' | 'grabId'>

export interface ReplacementDeps {
  sonarr: SonarrGateway
  files: ImportedFilesGateway
}

const REPLACED: Outcome = { action: 'replaced', reason: 'Arquivo na Lixeira, lançamento bloqueado e nova busca pedida', isFinal: true }

/** Runs a step; its failure becomes the outcome instead of an exception, so it is always recorded. */
async function runStep(failure: string, step: () => Promise<void>): Promise<Outcome | null> {
  try {
    await step()
    return null
  } catch (error: unknown) {
    return { action: 'half_done', reason: `${failure}: ${error instanceof Error ? error.message : String(error)}`, isFinal: false }
  }
}

/**
 * Recycles the file, then marks its download as failed. In this order because the mark starts Sonarr's search at once,
 * and with the file still on disk the search would refuse releases that are not an upgrade over it.
 * @example await replaceFile({ sonarr, files }, handled) // { action: 'replaced', ... }
 */
export async function replaceFile(deps: ReplacementDeps, replacement: Replacement): Promise<Outcome> {
  const { fileId, episodeIds } = replacement
  const failed = await runStep('O arquivo não foi para a Lixeira', () => deps.files.recycleFile(fileId, episodeIds))
  return failed ?? finishReplacement(deps, replacement)
}

/**
 * The part after the file is gone; safe to repeat, since a download already failed is not marked again.
 * @example await finishReplacement({ sonarr, files }, handled)
 */
export async function finishReplacement({ sonarr, files }: ReplacementDeps, replacement: Replacement): Promise<Outcome> {
  const notMarked = await runStep('Arquivo na Lixeira, mas o lançamento não foi bloqueado', () => markFailedOnce(files, replacement))
  if (notMarked) return notMarked
  const notSearched = await runStep('Lançamento bloqueado, mas a nova busca não foi pedida', async () => {
    if (!(await files.searchesAfterFailure())) await sonarr.searchEpisodes(replacement.episodeIds)
  })
  return notSearched ?? REPLACED
}

async function markFailedOnce(files: ImportedFilesGateway, { seriesId, grabId }: Replacement): Promise<void> {
  if (grabId === null) throw new Error('registro sem o id do download, esperado inteiro')
  const history = await files.readSeriesHistory(seriesId)
  const downloadId = history.find(({ id }) => id === grabId)?.downloadId
  const isFailed = history.some((record) => record.eventType === 'downloadFailed' && record.downloadId === downloadId)
  if (!isFailed) await files.markGrabFailed(grabId)
}
