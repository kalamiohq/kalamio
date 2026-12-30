import { describe, it, expect, vi } from 'vitest'

const dns = vi.hoisted(() => ({ lookup: vi.fn() }))
vi.mock('node:dns/promises', () => ({ default: dns }))

import { isPublicAddress, parsePublicUrl, lookupPublic, followPublicRedirects } from './fetch-public-page.js'

describe('isPublicAddress', () => {
  it.each(['93.184.216.34', '8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '2a00:1450:4001:80b::200e'])(
    'allows the public address %s',
    (address) => expect(isPublicAddress(address)).toBe(true),
  )

  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '198.18.0.1',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8',
    '2001:db8::1', '2002:c0a8:101::1', '64:ff9b::7f00:1', 'ff02::1',
  ])('blocks the non-public address %s', (address) => expect(isPublicAddress(address)).toBe(false))

  it.each(['localhost', 'example.com', '', undefined])('treats %s as not an address', (value) => {
    expect(isPublicAddress(value)).toBe(false)
  })
})

describe('parsePublicUrl', () => {
  it.each(['https://example.com/page?x=1', 'http://example.com', 'https://example.com:443/', 'http://93.184.216.34/'])(
    'accepts %s',
    (link) => expect(parsePublicUrl(link)).toBeInstanceOf(URL),
  )

  it.each([
    'not a link', 'ftp://example.com/file', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,hi',
    'http://user:pass@example.com/', 'http://example.com:8080/', 'https://example.com:80/',
    'http://127.0.0.1/', 'http://[::1]/', 'http://2130706433/', 'http://0x7f.0.0.1/',
    'http://169.254.169.254/latest/meta-data/', 'http://[::ffff:127.0.0.1]/',
  ])('rejects %s', (link) => {
    expect(() => parsePublicUrl(link)).toThrow(expect.objectContaining({ code: 'LINK_NOT_ALLOWED' }))
  })
})

describe('lookupPublic', () => {
  const lookup = (hostname, options) => new Promise((resolve) => {
    lookupPublic(hostname, options, (err, ...rest) => resolve({ err, rest }))
  })

  it('hands back the checked address', async () => {
    dns.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }])
    expect(await lookup('example.com', {})).toEqual({ err: null, rest: ['93.184.216.34', 4] })
  })

  it('hands back every address when asked for all of them', async () => {
    const answers = [{ address: '93.184.216.34', family: 4 }, { address: '2606:4700:4700::1111', family: 6 }]
    dns.lookup.mockResolvedValue(answers)
    expect(await lookup('example.com', { all: true })).toEqual({ err: null, rest: [answers] })
  })

  it('fails when the name resolves to a private address', async () => {
    dns.lookup.mockResolvedValue([{ address: '10.0.0.5', family: 4 }])
    const { err } = await lookup('internal.example', {})
    expect(err).toMatchObject({ code: 'LINK_NOT_ALLOWED' })
  })

  it('fails when any one of the answers is private', async () => {
    dns.lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }])
    const { err } = await lookup('mixed.example', { all: true })
    expect(err).toMatchObject({ code: 'LINK_NOT_ALLOWED' })
  })

  it('passes DNS errors through', async () => {
    dns.lookup.mockImplementation(async () => { throw Object.assign(new Error('not found'), { code: 'ENOTFOUND' }) })
    const { err } = await lookup('missing.example', {})
    expect(err).toMatchObject({ code: 'ENOTFOUND' })
  })
})

describe('followPublicRedirects', () => {
  const page = (body) => ({ status: 200, body })
  const redirect = (location) => ({ status: 302, location })

  it('returns the page when there is no redirect', async () => {
    const request = vi.fn().mockResolvedValue(page('<title>Hi</title>'))
    await expect(followPublicRedirects('https://example.com/', request)).resolves.toEqual(page('<title>Hi</title>'))
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('follows a redirect to another public page, relative links included', async () => {
    const request = vi.fn()
      .mockResolvedValueOnce(redirect('/moved'))
      .mockResolvedValueOnce(page('moved'))
    await expect(followPublicRedirects('https://example.com/old', request)).resolves.toEqual(page('moved'))
    expect(request.mock.calls[1][0].href).toBe('https://example.com/moved')
  })

  it('refuses a redirect to a private address without requesting it', async () => {
    const request = vi.fn().mockResolvedValueOnce(redirect('http://127.0.0.1/admin'))
    await expect(followPublicRedirects('https://example.com/', request))
      .rejects.toMatchObject({ code: 'LINK_NOT_ALLOWED' })
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('refuses a redirect to another scheme', async () => {
    const request = vi.fn().mockResolvedValueOnce(redirect('file:///etc/passwd'))
    await expect(followPublicRedirects('https://example.com/', request))
      .rejects.toMatchObject({ code: 'LINK_NOT_ALLOWED' })
  })

  it('stops after too many redirects', async () => {
    const request = vi.fn().mockResolvedValue(redirect('https://example.com/again'))
    await expect(followPublicRedirects('https://example.com/', request, { maxRedirects: 2 }))
      .rejects.toMatchObject({ code: 'LINK_NOT_ALLOWED' })
    expect(request).toHaveBeenCalledTimes(3)
  })

  it('refuses the first link before any request', async () => {
    const request = vi.fn()
    await expect(followPublicRedirects('http://10.0.0.1/', request)).rejects.toMatchObject({ code: 'LINK_NOT_ALLOWED' })
    expect(request).not.toHaveBeenCalled()
  })
})
