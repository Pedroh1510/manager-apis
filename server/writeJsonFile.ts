import { mkdir, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * Written aside and renamed, so a crash midway never leaves half a file.
 * @example await writeJsonFile('/app/data/anime-ids.json', saved)
 */
export async function writeJsonFile(path: string, content: unknown): Promise<void> {
  const partialPath = `${path}.partial`
  await mkdir(dirname(path), { recursive: true })
  await writeFile(partialPath, JSON.stringify(content))
  await rename(partialPath, path)
}
