import { Router } from 'express'
import { readPendencies, type PendencyDeps } from './pendencyReport.js'

/** A key may hold a whole file path. */
const MAX_KEY_LENGTH = 5000

interface IgnoredInput {
  key: string
  ignored: boolean
}

/**
 * `/api/pendencies`: GET the groups with the count, and PUT `/ignored` `{ key, ignored }` to ignore one or undo it.
 * GET answers 200 even with services down, since each group tells its own state.
 * @example app.use('/api/pendencies', createPendencyRoutes(deps))
 */
export function createPendencyRoutes(deps: PendencyDeps): Router {
  const router = Router()
  router.get('/', async (_req, res) => void res.json(await readPendencies(deps, new Date())))
  router.put('/ignored', async (req, res) => {
    const input: unknown = req.body
    if (!isIgnoredInput(input)) return void res.status(400).json({ error: `corpo inválido, esperado { key: texto de 1 a ${MAX_KEY_LENGTH} caracteres, ignored: true ou false }` })
    try {
      await deps.ignoredPendencies.setIgnored(input.key, input.ignored)
      res.status(204).end()
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error)
      deps.logger.error('ignored pendency not saved', { reason })
      res.status(500).json({ error: `não foi possível salvar: ${reason}` })
    }
  })
  return router
}

function isIgnoredInput(input: unknown): input is IgnoredInput {
  if (typeof input !== 'object' || input === null) return false
  const { key, ignored } = input as Partial<Record<keyof IgnoredInput, unknown>>
  return typeof key === 'string' && key.length > 0 && key.length <= MAX_KEY_LENGTH && typeof ignored === 'boolean'
}
