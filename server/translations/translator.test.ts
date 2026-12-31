// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeOllama, type FakeOllamaOptions } from '../test/FakeOllama.js'
import { OllamaTranslator, TRANSLATOR_CACHE_MS } from './translator.js'

let ollama: FakeOllama | undefined
let now = 0

afterEach(async () => {
  await ollama?.close()
  ollama = undefined
  now = 0
})

async function translatorFor(options: FakeOllamaOptions): Promise<OllamaTranslator> {
  ollama = await FakeOllama.start(options)
  return new OllamaTranslator({ url: `${ollama.url}/` }, 100, () => now)
}

describe('OllamaTranslator', () => {
  it('is online with the model, whatever its tag', async () => {
    const translator = await translatorFor({ models: ['gemma4:e4b-it-qat', 'legendas-ptbr:latest'] })
    expect(await translator.readStatus()).toEqual({ state: 'online', model: 'legendas-ptbr', hasModel: true, reason: null })
    expect(ollama!.requests).toEqual(['GET /api/tags'])
  })

  it('is online without the model', async () => {
    const translator = await translatorFor({ models: ['legendas-ptbr-old:latest'] })
    expect(await translator.readStatus()).toMatchObject({ state: 'online', hasModel: false })
  })

  it('is offline when it refuses, fails, hangs or answers something else', async () => {
    const cases: [FakeOllamaOptions, string][] = [
      [{ failStatus: 500 }, 'HTTP 500'],
      [{ body: '<html>' }, 'resposta inesperada'],
      [{ body: '{}' }, 'resposta inesperada'],
      [{ delayMs: 400 }, 'timeout'],
    ]
    for (const [options, reason] of cases) {
      const translator = await translatorFor(options)
      const status = await translator.readStatus()
      expect(status).toMatchObject({ state: 'offline', hasModel: false })
      expect(status.reason).toContain(reason)
      await ollama!.close()
    }
    expect(await new OllamaTranslator({ url: 'http://127.0.0.1:1' }).readStatus()).toMatchObject({ state: 'offline' })
  })

  it('asks ollama once per minute, even for simultaneous reads', async () => {
    const translator = await translatorFor({ models: ['legendas-ptbr:latest'] })
    await Promise.all([translator.readStatus(), translator.readStatus()])
    now = TRANSLATOR_CACHE_MS - 1
    await translator.readStatus()
    expect(ollama!.requests).toHaveLength(1)
    now = TRANSLATOR_CACHE_MS
    await translator.readStatus()
    expect(ollama!.requests).toHaveLength(2)
  })
})
