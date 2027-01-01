// @vitest-environment node
// Apart from telemetry.test.ts because both mostly wait on real time: as two files they wait side by side.
import type { AddressInfo } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import express from 'express'
import { describe, expect, it } from 'vitest'
import { closedPort } from '../test/ports.js'
import { startTelemetry } from './sdk.js'

describe('collector unreachable', () => {
  it('app keeps serving while collector is unreachable', async () => {
    const failures: unknown[] = []
    const onFailure = (error: unknown) => failures.push(error)
    process.on('unhandledRejection', onFailure)
    process.on('uncaughtException', onFailure)

    const sdk = startTelemetry(
      { serviceName: 'manager-apis', endpoint: `http://127.0.0.1:${await closedPort()}` },
      { exportIntervalMillis: 500 },
    )
    const app = express()
    app.get('/ping', (_req, res) => void res.status(200).send('pong'))
    const server = app.listen(0, '127.0.0.1')
    await new Promise((resolve) => server.once('listening', resolve))
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/ping`)

    await sleep(10_000)
    server.close()
    await sdk.shutdown().catch(() => {})
    process.off('unhandledRejection', onFailure)
    process.off('uncaughtException', onFailure)

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('pong')
    expect(failures).toEqual([])
  }, 30_000)
})
