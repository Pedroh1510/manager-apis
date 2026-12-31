// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { FakeSonarrApi } from '../test/FakeSonarrApi.js'
import { FetchSonarrGateway, SonarrNotFoundError } from './sonarrGateway.js'

const wire = {
  id: 1, title: 'The Wire', sortTitle: 'the wire', year: 2002, status: 'ended', qualityProfileId: 21,
  path: '/tv/The Wire', monitored: true, tags: [3], seasons: [{ seasonNumber: 1, monitored: true }],
}

let sonarr: FakeSonarrApi | undefined

afterEach(async () => {
  await sonarr?.close()
  sonarr = undefined
})

async function gatewayWithWire() {
  sonarr = await FakeSonarrApi.start({ series: [wire], qualityProfiles: [{ id: 21, name: 'Any · Legenda pt-BR', cutoff: 3, items: [] }] })
  return new FetchSonarrGateway({ url: sonarr.url, apiKey: 'k3y' })
}

describe('FetchSonarrGateway series profile', () => {
  it('reads the profile of a series and the ones it could move to', async () => {
    const gateway = await gatewayWithWire()
    expect(await gateway.readSeriesProfile(1)).toEqual({ title: 'The Wire', profileId: 21, profiles: [{ id: 21, name: 'Any · Legenda pt-BR' }] })
  })

  it('lists the profile name of every series', async () => {
    const gateway = await gatewayWithWire()
    expect(await gateway.listSeriesProfiles()).toEqual([{ seriesId: 1, profileName: 'Any · Legenda pt-BR' }])
  })

  it('changes only the profile: no search, no delete, the rest of the series unchanged', async () => {
    const gateway = await gatewayWithWire()
    await gateway.setSeriesProfile(1, 23)
    expect(sonarr!.writes).toEqual([expect.objectContaining({ method: 'PUT', url: '/api/v3/series/1', body: { ...wire, qualityProfileId: 23 } })])
  })

  it('an unknown series throws without writing', async () => {
    const gateway = await gatewayWithWire()
    await expect(gateway.readSeriesProfile(9)).rejects.toThrow(SonarrNotFoundError)
    await expect(gateway.setSeriesProfile(9, 23)).rejects.toThrow(SonarrNotFoundError)
    expect(sonarr!.writes).toEqual([])
  })
})
