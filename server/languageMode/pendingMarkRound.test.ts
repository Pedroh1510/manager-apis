// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import { createJsonLogger } from '../logger.js'
import { FakeLingarrGateway } from '../test/FakeLingarrGateway.js'
import { FakeSonarrGateway } from '../test/FakeSonarrGateway.js'
import { InMemoryPendingMarks } from '../test/InMemoryPendingMarks.js'
import { markPendingSeries } from './pendingMarkRound.js'

const PROFILES = [{ id: 35, name: 'HD · EN + tradução' }, { id: 34, name: 'HD · Legenda pt-BR' }, { id: 2, name: 'SD' }]
const inProfile = (profileId: number) => new FakeSonarrGateway({ qualityProfiles: PROFILES, seriesProfiles: { 7: { title: 'Frieren', profileId }, 8: { title: 'Andor', profileId } } })
const MARKED = (sonarrId: number, title: string) => ({ series: { sonarrId, title }, isTranslated: true })

let logs: string[]

beforeEach(() => {
  logs = []
})

const run = (sonarr: FakeSonarrGateway, lingarr: FakeLingarrGateway, pending: InMemoryPendingMarks) =>
  markPendingSeries({ sonarr, lingarr, pending, logger: createJsonLogger((line) => logs.push(line)) })

describe('markPendingSeries', () => {
  it('marks what lingarr has by now and forgets it', async () => {
    const pending = new InMemoryPendingMarks([7])
    const lingarr = new FakeLingarrGateway({ translated: { 7: false, 8: false } })
    await run(inProfile(35), lingarr, pending)
    expect(lingarr.writes).toEqual([MARKED(7, 'Frieren')])
    expect([pending.seriesIds, lingarr.syncs]).toEqual([[], 0])
    expect(logs.join('\n')).toContain('pending series marked for translation')
  })

  it('never touches a series that is not pending, even unmarked in the translated mode', async () => {
    const lingarr = new FakeLingarrGateway({ translated: { 7: false } })
    const sonarr = inProfile(35)
    await run(sonarr, lingarr, new InMemoryPendingMarks())
    expect([lingarr.writes, sonarr.calls]).toEqual([[], []])
  })

  it('asks for one sync when lingarr still lacks the series, and keeps them pending', async () => {
    const pending = new InMemoryPendingMarks([7, 8])
    const lingarr = new FakeLingarrGateway()
    await run(inProfile(35), lingarr, pending)
    expect([pending.seriesIds, lingarr.syncs, lingarr.writes]).toEqual([[7, 8], 1, []])
  })

  it.each([
    ['left the translated mode', inProfile(34)],
    ['sits in a profile without a mode', inProfile(2)],
    ['left sonarr', new FakeSonarrGateway({ qualityProfiles: PROFILES })],
  ])('forgets a series that %s, without marking it', async (_case, sonarr) => {
    const pending = new InMemoryPendingMarks([7])
    const lingarr = new FakeLingarrGateway({ translated: { 7: false } })
    await run(sonarr, lingarr, pending)
    expect([pending.seriesIds, lingarr.writes]).toEqual([[], []])
  })

  it('forgets a series already marked, without marking it again', async () => {
    const pending = new InMemoryPendingMarks([7])
    const lingarr = new FakeLingarrGateway({ translated: { 7: true } })
    await run(inProfile(35), lingarr, pending)
    expect([pending.seriesIds, lingarr.writes]).toEqual([[], []])
  })

  it('does not mark a series the user took out while the round was running', async () => {
    const pending = new InMemoryPendingMarks([7])
    const lingarr = new FakeLingarrGateway({ translated: { 7: false } })
    lingarr.onIsTranslated = () => pending.remove(7)
    await run(inProfile(35), lingarr, pending)
    expect(lingarr.writes).toEqual([])
  })

  it.each([
    ['lingarr', inProfile(35), new FakeLingarrGateway({ failWith: 'Lingarr fora' }), 'Lingarr fora'],
    ['sonarr', new FakeSonarrGateway({ failWith: 'Sonarr fora' }), new FakeLingarrGateway(), 'Sonarr fora'],
  ])('keeps everything while %s is down', async (_name, sonarr, lingarr, reason) => {
    const pending = new InMemoryPendingMarks([7])
    await run(sonarr, lingarr, pending)
    expect(pending.seriesIds).toEqual([7])
    expect(logs.join('\n')).toContain(reason)
  })

  it('an unreadable record is logged and never rejects', async () => {
    const pending = new InMemoryPendingMarks([7])
    pending.error = new Error('ilegíveis')
    await run(inProfile(35), new FakeLingarrGateway(), pending)
    expect(JSON.parse(logs[0])).toMatchObject({ level: 'error', msg: 'pending translation marks failed', reason: 'ilegíveis' })
  })
})
