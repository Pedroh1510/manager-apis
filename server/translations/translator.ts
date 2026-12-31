import type { TranslatorConfig } from '../config.js'
import { describeFetchFailure } from '../describeFetchFailure.js'

/** The model Lingarr asks for (its LOCAL_AI_MODEL). */
export const TRANSLATOR_MODEL = 'legendas-ptbr'

export interface TranslatorStatus {
  state: 'online' | 'offline'
  model: string
  /** Always false while offline. */
  hasModel: boolean
  /** Why it is offline; null when online. */
  reason: string | null
}

/** What the routes need from the machine that translates. */
export interface Translator {
  /** Never rejects: being offline is an answer, since the PC is often turned off. */
  readStatus(): Promise<TranslatorStatus>
}

export const TRANSLATOR_TIMEOUT_MS = 3000
export const TRANSLATOR_CACHE_MS = 60_000
const TAGS_PATH = '/api/tags'

/**
 * Asks Ollama for its models at most once a minute.
 * @example (await new OllamaTranslator(config.translator).readStatus()).state // 'offline'
 */
export class OllamaTranslator implements Translator {
  private cached: { status: Promise<TranslatorStatus>; expiresAt: number } | undefined

  constructor(
    private readonly config: TranslatorConfig,
    private readonly timeoutMs = TRANSLATOR_TIMEOUT_MS,
    private readonly now: () => number = Date.now,
  ) {}

  readStatus(): Promise<TranslatorStatus> {
    if (this.cached && this.now() < this.cached.expiresAt) return this.cached.status
    const status = this.probe()
    this.cached = { status, expiresAt: this.now() + TRANSLATOR_CACHE_MS }
    return status
  }

  private async probe(): Promise<TranslatorStatus> {
    try {
      const res = await fetch(`${this.config.url.replace(/\/$/, '')}${TAGS_PATH}`, { signal: AbortSignal.timeout(this.timeoutMs) })
      if (!res.ok) return offline(`HTTP ${res.status} em ${TAGS_PATH}`)
      const names = modelNames(await res.json().catch(() => null))
      if (!names) return offline(`resposta inesperada em ${TAGS_PATH}`)
      return { state: 'online', model: TRANSLATOR_MODEL, hasModel: names.some((name) => name.split(':')[0] === TRANSLATOR_MODEL), reason: null }
    } catch (error: unknown) {
      return offline(describeFetchFailure(error))
    }
  }
}

const offline = (reason: string): TranslatorStatus => ({ state: 'offline', model: TRANSLATOR_MODEL, hasModel: false, reason })

/** null when the body is not Ollama's list. */
function modelNames(body: unknown): string[] | null {
  const models = (body as { models?: unknown } | null)?.models
  if (!Array.isArray(models)) return null
  return models.map((model: { name?: unknown }) => String(model?.name))
}
