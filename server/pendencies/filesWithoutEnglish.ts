import { basename } from 'node:path'
import { findEnglishSubtitle } from '../nothingToTranslate/englishSubtitle.js'
import type { HandledImport } from '../nothingToTranslate/handledImports.js'
import type { ImportedFile, ImportedFilesGateway } from '../nothingToTranslate/importedFilesGateway.js'

type FilesReader = Pick<ImportedFilesGateway, 'listFilesSince' | 'listFolderOf'>

const THE_BEGINNING = new Date(0)

/**
 * The record is from the day of the import, so this asks Sonarr again: which of those files are still there without English.
 * @example await findFilesWithoutEnglish(files, [{ fileId: 900, seriesId: 217 }]) // Set { 900 }
 */
export async function findFilesWithoutEnglish(files: FilesReader, entries: Pick<HandledImport, 'fileId' | 'seriesId'>[]): Promise<Set<number>> {
  const fileIds = new Set(entries.map(({ fileId }) => fileId))
  const seriesIds = [...new Set(entries.map(({ seriesId }) => seriesId))]
  const inLibrary = (await Promise.all(seriesIds.map((seriesId) => files.listFilesSince(seriesId, THE_BEGINNING)))).flat()
  const checked = await Promise.all(inLibrary.filter(({ id }) => fileIds.has(id)).map(async (file) => ({ id: file.id, isMissing: !(await hasEnglish(files, file)) })))
  return new Set(checked.filter(({ isMissing }) => isMissing).map(({ id }) => id))
}

async function hasEnglish(files: FilesReader, { path, subtitles }: ImportedFile): Promise<boolean> {
  return findEnglishSubtitle(subtitles, basename(path), await files.listFolderOf(path)) === 'present'
}
