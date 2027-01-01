import { readFile } from 'node:fs/promises'

export interface JsonListFile {
  path: string
  /** The property that holds the list. */
  key: string
  /** Start of the error message, in pt-BR. */
  unreadable: string
}

/**
 * The list kept in `{ [key]: [...] }`; empty only when the file does not exist, since guessing "empty" would lose what it holds.
 * @example await readJsonList<number>({ path: '/app/data/x.json', key: 'ids', unreadable: 'ids ilegíveis' })
 */
export async function readJsonList<T>({ path, key, unreadable }: JsonListFile): Promise<T[]> {
  try {
    const list = (JSON.parse(await readFile(path, 'utf8')) as Record<string, T[] | undefined>)[key]
    if (!Array.isArray(list)) throw new Error(`esperado { "${key}": [...] }`)
    return list
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw new Error(`${unreadable} em ${path}: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
  }
}
