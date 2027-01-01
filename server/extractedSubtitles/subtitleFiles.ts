import { constants } from 'node:fs'
import { access, lstat, readdir, realpath, stat, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export interface VideoOnDisk {
  path: string
  /** Bytes, as Sonarr last read them. */
  size: number
}

/** What the cleaning needs from the disk; the fake in server/test implements it too. */
export interface SubtitleFiles {
  /** @throws when the series folder is not usable */
  assertReady(): Promise<void>
  /**
   * Names of the regular files in the folder of a video.
   * @throws when the video is outside the series folder, behind a link, or not the file Sonarr read
   */
  listBeside(video: VideoOnDisk, seriesPath: string): Promise<string[]>
  /** Erases for good: only for paths that came from `listBeside`. */
  remove(path: string): Promise<void>
}

/** What the subtitles of a series page need from the disk; the fake in server/test implements it too. */
export interface SeriesFolder {
  /**
   * Full paths of the regular files of a series, in every season folder.
   * @throws when the folder is missing, outside the series folder or behind a link
   */
  listSeriesFiles(seriesPath: string): Promise<string[]>
}

function isInside(path: string, folder: string): boolean {
  const fromFolder = relative(folder, path)
  return fromFolder !== '' && fromFolder !== '..' && !fromFolder.startsWith(`..${sep}`) && !isAbsolute(fromFolder)
}

/**
 * The series folder on disk, mounted at the same path as in Sonarr.
 * @example await new FsSubtitleFiles('/tv').listBeside({ path: '/tv/Primal/S01E01.mkv', size: 5 }, '/tv/Primal')
 */
export class FsSubtitleFiles implements SubtitleFiles, SeriesFolder {
  constructor(private readonly root: string) {}

  async assertReady(): Promise<void> {
    const invalid = (reason: string) => new Error(`SONARR_SERIES_DIR inválida: "${this.root}", ${reason}`)
    if (!isAbsolute(this.root)) throw invalid('esperado caminho absoluto')
    const info = await stat(this.root).catch(() => null)
    if (!info?.isDirectory()) throw invalid('esperado pasta existente')
    await access(this.root, constants.W_OK).catch(() => {
      throw invalid('pasta sem permissão de escrita')
    })
  }

  async listBeside(video: VideoOnDisk, seriesPath: string): Promise<string[]> {
    const path = resolve(video.path)
    this.assertInsideRoot(seriesPath)
    if (!isInside(path, seriesPath)) throw new Error(`vídeo fora da pasta da série: ${path}`)
    const folder = dirname(path)
    await this.assertNoLinks(folder)
    const info = await lstat(path)
    // Another size means the tracks Sonarr knows may be gone from the file, e.g. after a transcode.
    if (!info.isFile() || info.size !== video.size) throw new Error('o vídeo mudou desde a última leitura do Sonarr')
    const entries = await readdir(folder, { withFileTypes: true })
    return entries.filter((entry) => entry.isFile()).map(({ name }) => name)
  }

  async listSeriesFiles(seriesPath: string): Promise<string[]> {
    this.assertInsideRoot(seriesPath)
    await this.assertNoLinks(seriesPath)
    const entries = await readdir(seriesPath, { withFileTypes: true, recursive: true })
    return entries.filter((entry) => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name))
  }

  async remove(path: string): Promise<void> {
    await unlink(path)
  }

  private assertInsideRoot(seriesPath: string): void {
    if (!isInside(seriesPath, this.root)) throw new Error(`pasta da série fora de ${this.root}: ${seriesPath}`)
  }

  /** The root itself may be a link; nothing below it may. */
  private async assertNoLinks(folder: string): Promise<void> {
    const expected = join(await realpath(this.root), relative(this.root, folder))
    if ((await realpath(folder)) !== expected) throw new Error(`a pasta passa por um link simbólico: ${folder}`)
  }
}
