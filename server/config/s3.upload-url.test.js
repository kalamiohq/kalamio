import { describe, it, expect, vi, afterAll } from 'vitest'

// The real AWS SDK presigner (no network: signing is local). Fake credentials, set before s3.js
// builds its client.
const saved = vi.hoisted(() => {
  const keys = ['AWS_ACCESS_KEY', 'AWS_SECRET_ACCESS_KEY', 'AWS_BUCKET', 'AWS_REGION', 'S3_ENDPOINT']
  const before = Object.fromEntries(keys.map((key) => [key, process.env[key]]))
  Object.assign(process.env, {
    AWS_ACCESS_KEY: 'AKIAIOSFODNN7EXAMPLE',
    AWS_SECRET_ACCESS_KEY: 'test-secret',
    AWS_BUCKET: 'test-bucket',
    AWS_REGION: 'ap-south-1',
  })
  delete process.env.S3_ENDPOINT
  return before
})

import { generateUploadURL, MAX_UPLOAD_BYTES } from './s3.js'

afterAll(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe('generateUploadURL', () => {
  it('signs the exact upload size into the URL', async () => {
    const url = new URL(await generateUploadURL('image/png', 1234))
    expect(url.searchParams.get('X-Amz-SignedHeaders').split(';')).toContain('content-length')
  })

  it.each([0, -1, 1.5, MAX_UPLOAD_BYTES + 1, undefined, '1234'])('refuses a size of %s', async (size) => {
    await expect(generateUploadURL('image/png', size)).rejects.toThrow(RangeError)
  })
})
