import { describe, it, expect, vi } from 'vitest'
import express from 'express'
import request from 'supertest'

const fetchPublicPage = vi.hoisted(() => vi.fn())
vi.mock('../utils/fetch-public-page.js', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPublicPage,
}))
// The response cache has its own tests (middleware/cache.test.js). Here it would call Upstash.
vi.mock('../middleware/cache.js', () => ({ cacheResponse: () => (req, res, next) => next() }))

import metadataRoutes from './metadata.routes.js'

const app = express().use(express.json()).use('/api/v1', metadataRoutes)
const preview = (url) => request(app).post('/api/v1/url-metadata').send({ url })
const EMPTY = { title: '', description: '', image: '', siteName: '' }

describe('POST /url-metadata', () => {
  it('reads the meta tags of a public page', async () => {
    fetchPublicPage.mockResolvedValue({
      status: 200,
      body: '<head><title>Fallback</title><meta property="og:title" content="A post"><meta name="description" content="About it"></head>',
    })

    const res = await preview('https://example.com/post')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ title: 'A post', description: 'About it', image: '', siteName: '' })
    expect(fetchPublicPage).toHaveBeenCalledWith('https://example.com/post', expect.any(Object))
  })

  it.each(['http://127.0.0.1:8080/', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd', 'http://[::1]/'])(
    'returns an empty card for %s without fetching it',
    async (url) => {
      const res = await preview(url)
      expect(res.status).toBe(200)
      expect(res.body).toEqual(EMPTY)
      expect(fetchPublicPage).not.toHaveBeenCalled()
    },
  )

  it('returns an empty card when the fetch is refused later, for example at a redirect', async () => {
    fetchPublicPage.mockImplementation(async () => {
      throw Object.assign(new Error('Address not allowed'), { code: 'LINK_NOT_ALLOWED' })
    })
    const res = await preview('https://example.com/redirects-inward')
    expect(res.status).toBe(200)
    expect(res.body).toEqual(EMPTY)
  })

  it('requires a url', async () => {
    const res = await request(app).post('/api/v1/url-metadata').send({})
    expect(res.status).toBe(400)
  })
})
