import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { RawCommand, RawImportCandidate, RawQuality, RawQueueRecord } from '../sonarr/manualImport.js'
import type { RawCalendarEpisode } from '../sonarr/calendarEpisodes.js'
import type { RawMissingEpisode, RawMissingPage } from '../sonarr/missingEpisodes.js'
import type { RawEpisodeFile, RawSeries } from '../sonarr/seriesDetail.js'
import type { RawNumberedEpisode, RawNumberedSeries } from '../sonarr/seriesNumbering.js'
import type { RawLookupSeries } from '../sonarr/seriesLookup.js'

export interface FakeSonarrOptions {
  series?: (RawSeries & RawNumberedSeries)[]
  episodes?: RawNumberedEpisode[]
  episodeFiles?: RawEpisodeFile[]
  /** seriesId -> poster-500.jpg bytes */
  posters?: Record<number, Buffer>
  health?: { type: string; message: string; source?: string }[]
  queueTotal?: number
  rootFolders?: { path: string; freeSpace: number }[]
  releases?: unknown[]
  /** Status for POST /release; 404 simulates a release that left Sonarr's cache. */
  grabStatus?: number
  /** Every `/series/lookup` answer; a `tvdb:<id>` term narrows it to that id. */
  lookup?: RawLookupSeries[]
  qualityProfiles?: unknown[]
  qualityDefinitions?: { quality: RawQuality }[]
  languages?: { id: number; name: string }[]
  /** Runs on each POST /command, e.g. to move the file as Sonarr does. */
  onCommand?: (body: unknown) => void
  missing?: RawMissingPage
  /** Every missing episode; `/wanted/missing` slices it by the asked page and pageSize, like Sonarr. Wins over `missing`. */
  missingEpisodes?: RawMissingEpisode[]
  /** Every `/calendar` answer, whatever the window. */
  calendar?: RawCalendarEpisode[]
  /** Status and body for POST /series (default 201 echoing the request). */
  addStatus?: number
  addResponse?: unknown
  queue?: RawQueueRecord[]
  importCandidates?: RawImportCandidate[]
  /** id returned by POST /command (default 1). */
  commandId?: number
  /** GET /command/:id answers; unknown ids get 404. */
  commands?: Record<number, RawCommand>
  /** Status for every DELETE (default 200). */
  deleteStatus?: number
  /** Extra wait on DELETE only: a recycle bin on another disk. */
  deleteDelayMs?: number
  /** Status for PUT /episode/monitor (default 202). */
  monitorStatus?: number
  /** Answer every request with this status instead of data. */
  failStatus?: number
  delayMs?: number
  /** GET /history/series, whatever the series. */
  history?: unknown[]
  /** GET /filesystem: folder with its trailing slash -> file names; an unknown folder answers empty, like Sonarr. */
  folders?: Record<string, string[]>
  /** GET /config/mediamanagement */
  mediaManagement?: { recycleBin?: string; autoUnmonitorPreviouslyDownloadedEpisodes: boolean }
  /** GET /config/downloadclient */
  downloadClient?: { autoRedownloadFailed: boolean; autoRedownloadFailedFromInteractiveSearch: boolean }
}

export interface RecordedSonarrRequest {
  method: string
  url: string
  apiKey: string | undefined
  body: unknown
}

/**
 * Local stand-in for Sonarr's API v3, enough for the real fetch gateway.
 * @example const sonarr = await FakeSonarrApi.start({ series: [wire] })
 */
export class FakeSonarrApi {
  readonly requests: RecordedSonarrRequest[] = []

  private constructor(private readonly server: Server, private readonly options: FakeSonarrOptions) {}

  static async start(options: FakeSonarrOptions = {}): Promise<FakeSonarrApi> {
    // Requests only arrive after listen(), when `fake` is already initialised.
    const server = createServer((req, res) => void fake.handle(req, res))
    const fake = new FakeSonarrApi(server, options)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return fake
  }

  get url(): string {
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`
  }

  close(): Promise<void> {
    this.server.closeAllConnections()
    return new Promise((resolve) => this.server.close(() => resolve()))
  }

  /** Writes only, in order: what the gateway asked Sonarr to change. */
  get writes(): RecordedSonarrRequest[] {
    return this.requests.filter((request) => request.method !== 'GET')
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readJsonBody(req)
    this.requests.push({ method: req.method ?? 'GET', url: req.url ?? '', apiKey: req.headers['x-api-key'] as string | undefined, body })
    if (this.options.delayMs) await new Promise((resolve) => setTimeout(resolve, this.options.delayMs))
    if (req.method === 'DELETE' && this.options.deleteDelayMs) await new Promise((resolve) => setTimeout(resolve, this.options.deleteDelayMs))
    if (this.options.failStatus) return void res.writeHead(this.options.failStatus).end('fail')
    const url = new URL(req.url ?? '/', 'http://fake')
    if (req.method !== 'GET') return this.answerWrite(req.method ?? '', url.pathname, body, res)
    const poster = url.pathname.match(/^\/api\/v3\/mediacover\/(\d+)\/poster-500\.jpg$/)
    if (poster) return this.sendPoster(Number(poster[1]), res)
    const data = this.route(url)
    if (data === undefined) return void res.writeHead(404).end('Not Found')
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
  }

  private route(url: URL): unknown {
    const { series = [], episodes = [] } = this.options
    const one = url.pathname.match(/^\/api\/v3\/series\/(\d+)$/)
    if (one) return series.find((item) => item.id === Number(one[1]))
    const episode = url.pathname.match(/^\/api\/v3\/episode\/(\d+)$/)
    if (episode) return episodes.find((item) => item.id === Number(episode[1]))
    const episodeFile = url.pathname.match(/^\/api\/v3\/episodefile\/(\d+)$/)
    if (episodeFile) return this.options.episodeFiles?.find((item) => item.id === Number(episodeFile[1]))
    const command = url.pathname.match(/^\/api\/v3\/command\/(\d+)$/)
    if (command) return this.options.commands?.[Number(command[1])]
    const routes: Record<string, unknown> = {
      '/api/v3/system/status': { version: '4.0.9.2244' },
      '/api/v3/health': this.options.health ?? [],
      '/api/v3/queue/status': { totalCount: this.options.queueTotal ?? 0 },
      '/api/v3/rootfolder': this.options.rootFolders ?? [],
      '/api/v3/series': series,
      '/api/v3/release': this.options.releases ?? [],
      '/api/v3/series/lookup': this.lookup(url.searchParams.get('term') ?? ''),
      '/api/v3/qualitydefinition': this.options.qualityDefinitions ?? [],
      '/api/v3/language': this.options.languages ?? [],
      '/api/v3/qualityprofile': this.options.qualityProfiles ?? [],
      '/api/v3/queue': { page: 1, pageSize: 200, totalRecords: this.options.queue?.length ?? 0, records: this.options.queue ?? [] },
      '/api/v3/queue/details': (this.options.queue ?? []).filter((record) => !url.searchParams.has('seriesId') || record.seriesId === Number(url.searchParams.get('seriesId'))),
      '/api/v3/manualimport': this.options.importCandidates ?? [],
      '/api/v3/calendar': this.options.calendar ?? [],
      '/api/v3/wanted/missing': this.missingPage(url.searchParams),
      // An episode without a seriesId belongs to whichever series is asked.
      '/api/v3/episode': url.searchParams.has('seriesId')
        ? episodes.filter(({ seriesId }) => seriesId === undefined || seriesId === Number(url.searchParams.get('seriesId')))
        : [],
      '/api/v3/history/series': this.options.history ?? [],
      '/api/v3/filesystem': { directories: [], files: (this.options.folders?.[url.searchParams.get('path') ?? ''] ?? []).map((name) => ({ type: 'file', name })) },
      '/api/v3/config/mediamanagement': this.options.mediaManagement,
      '/api/v3/config/downloadclient': this.options.downloadClient,
      '/api/v3/episodefile': this.options.episodeFiles ?? [],
    }
    return routes[url.pathname]
  }

  private missingPage(params: URLSearchParams): RawMissingPage {
    const { missingEpisodes, missing = { page: 1, pageSize: 20, totalRecords: 0, records: [] } } = this.options
    if (!missingEpisodes) return missing
    const page = Number(params.get('page'))
    const pageSize = Number(params.get('pageSize'))
    return { page, pageSize, totalRecords: missingEpisodes.length, records: missingEpisodes.slice((page - 1) * pageSize, page * pageSize) }
  }

  private lookup(term: string): RawLookupSeries[] {
    const all = this.options.lookup ?? []
    const tvdb = term.match(/^tvdb:(\d+)$/)
    return tvdb ? all.filter((series) => series.tvdbId === Number(tvdb[1])) : all
  }

  private answerWrite(method: string, path: string, body: unknown, res: ServerResponse): void {
    if (method === 'POST' && path === '/api/v3/release') return void res.writeHead(this.options.grabStatus ?? 200).end('{}')
    if (method === 'POST' && path === '/api/v3/series') {
      const answer = JSON.stringify(this.options.addResponse ?? body ?? {})
      return void res.writeHead(this.options.addStatus ?? 201, { 'Content-Type': 'application/json' }).end(answer)
    }
    if (method === 'POST' && /^\/api\/v3\/history\/failed\/\d+$/.test(path)) return void res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}')
    if (method === 'DELETE' && /^\/api\/v3\/(episodefile\/(\d+|bulk)|series\/\d+)$/.test(path)) {
      return void res.writeHead(this.options.deleteStatus ?? 200, { 'Content-Type': 'application/json' }).end('{}')
    }
    const statuses: Record<string, number> = { 'PUT /api/v3/episode/monitor': this.options.monitorStatus ?? 202, 'POST /api/v3/command': 201 }
    const isSeriesPut = method === 'PUT' && /^\/api\/v3\/series\/\d+$/.test(path)
    const status = isSeriesPut ? 202 : statuses[`${method} ${path}`]
    if (!status) return void res.writeHead(404).end('Not Found')
    if (path === '/api/v3/command') this.options.onCommand?.(body)
    // Sonarr answers a command with the queued command, including its id.
    const answer = path === '/api/v3/command' ? { ...(body as object), id: this.options.commandId ?? 1, status: 'queued' } : body ?? {}
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer))
  }

  private sendPoster(seriesId: number, res: ServerResponse): void {
    const bytes = this.options.posters?.[seriesId]
    if (!bytes) return void res.writeHead(404).end('Not Found')
    res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(bytes)
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const text = Buffer.concat(chunks).toString()
  return text ? JSON.parse(text) : undefined
}
