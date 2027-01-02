import type { IncomingMessage } from 'node:http'
import type { DubbedSource } from './dubbedSources.js'
import { assertAccepted } from './siteAnswer.js'
import { DubbedSiteError } from './siteErrors.js'

/** A long entry has some hundred bytes per episode. */
export const MAX_ANSWER_BYTES = 5 * 1024 * 1024
/** Longest time for a whole answer of an addon. */
export const ANSWER_TIMEOUT_MS = 30 * 1000

export const asRecord = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {})

/** @example asList(streams, FENIXFLIX, 'lista de streams') */
export function asList(value: unknown, { name }: DubbedSource, subject: string): unknown[] {
  if (Array.isArray(value)) return value
  throw new DubbedSiteError(`${subject} do ${name} em formato inesperado: recebido ${typeof value}, esperada uma lista`)
}

async function readLimited(res: IncomingMessage, { name }: DubbedSource): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of res) {
    size += (chunk as Buffer).length
    if (size > MAX_ANSWER_BYTES) throw new DubbedSiteError(`resposta do ${name} maior que o limite de ${MAX_ANSWER_BYTES} bytes`)
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks).toString()
}

function parseJson(text: string, { name }: DubbedSource): unknown {
  try {
    // nosemgrep: own-unvalidated-json-parse — typed as unknown; whoever calls it checks each field
    return JSON.parse(text)
  } catch {
    throw new DubbedSiteError(`resposta do ${name} não é JSON`)
  }
}

/**
 * The JSON of a Stremio addon, only from a 200 and up to 5 MB.
 * @example asRecord(await readAddonJson(res, FENIXFLIX)).streams
 */
export async function readAddonJson(res: IncomingMessage, source: DubbedSource): Promise<unknown> {
  await assertAccepted(res, source, () => true, '')
  return parseJson(await readLimited(res, source), source)
}
