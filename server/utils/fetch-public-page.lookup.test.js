import { describe, it, expect } from 'vitest'
import { fetchPublicPage } from './fetch-public-page.js'

// No mocks: a real request whose hostname resolves to a loopback address. The check lives in the
// socket's DNS lookup, so this fails before any connection is made, and needs no network.
describe('fetchPublicPage', () => {
  it('refuses a hostname that resolves to this machine', async () => {
    await expect(fetchPublicPage('http://localhost/')).rejects.toMatchObject({ code: 'LINK_NOT_ALLOWED' })
  })
})
