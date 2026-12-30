import { describe, it, expect, vi, beforeAll } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'

const s3 = vi.hoisted(() => ({ generateUploadURL: vi.fn() }))
vi.mock('../config/s3.js', () => ({
  generateUploadURL: s3.generateUploadURL,
  toPublicS3Url: (url) => url,
  keyForOwnedUrl: () => null,
  getObjectStream: vi.fn(),
  MAX_UPLOAD_BYTES: 5 * 1024 * 1024,
}))

import uploadRoutes from './upload.routes.js'

const app = express().use('/api/v1', uploadRoutes)

// The route is rate-limited to 10 requests a minute, so this file stays under that.
describe('GET /get-upload-url', () => {
  let token
  const ask = (query) => request(app).get(`/api/v1/get-upload-url?${query}`).set('Authorization', `Bearer ${token}`)

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    token = jwt.sign({ id: 'writer-1' }, process.env.JWT_ACCESS_SECRET)
  })

  it('signs a URL for the declared size', async () => {
    s3.generateUploadURL.mockResolvedValue('https://test-bucket.example/abc.png?X-Amz-Signature=1')

    const res = await ask('type=image/png&size=2048')

    expect(res.status).toBe(200)
    expect(res.body.uploadURL).toBe('https://test-bucket.example/abc.png?X-Amz-Signature=1')
    expect(s3.generateUploadURL).toHaveBeenCalledWith('image/png', 2048)
  })

  it.each(['', 'size=0', 'size=1.5', 'size=12abc', `size=${5 * 1024 * 1024 + 1}`, 'size=1&size=2'])(
    'refuses an upload size of "%s"',
    async (sizeQuery) => {
      const res = await ask(`type=image/png&${sizeQuery}`)
      expect(res.status).toBe(400)
      expect(s3.generateUploadURL).not.toHaveBeenCalled()
    },
  )

  it('still refuses file types that are not images', async () => {
    const res = await ask('type=text/html&size=100')
    expect(res.status).toBe(400)
    expect(s3.generateUploadURL).not.toHaveBeenCalled()
  })
})
