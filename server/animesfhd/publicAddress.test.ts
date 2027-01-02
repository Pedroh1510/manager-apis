// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { isPublicAddress } from './publicAddress.js'

describe('isPublicAddress', () => {
  it('accepts addresses of the internet', () => {
    for (const address of ['1.1.1.1', '172.32.0.1', '104.21.5.9', '2606:4700::1111']) expect(isPublicAddress(address), address).toBe(true)
  })

  it('refuses this machine, the local network and reserved ranges', () => {
    const refused = [
      '127.0.0.1', '0.0.0.0', '10.0.0.2', '172.16.0.1', '172.31.255.255', '192.168.0.10', '169.254.169.254', '100.64.0.1', '198.18.0.1', '224.0.0.1', '255.255.255.255',
      '::1', '::', 'fe80::1', 'fd00::1', 'ff02::1', '::ffff:10.0.0.2', '::ffff:a00:2', '64:ff9b::a00:2', '2002:a00:2::1', '2001:0:a00:2::1', '2001:db8::1',
    ]
    for (const address of refused) expect(isPublicAddress(address), address).toBe(false)
  })

  it('refuses what is not an address', () => {
    expect([isPublicAddress(''), isPublicAddress('example.com')]).toEqual([false, false])
  })
})
