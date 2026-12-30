import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), compressImage: vi.fn() }))
vi.mock('./api', () => ({ default: { get: mocks.get } }))
vi.mock('axios', () => ({ default: mocks.put }))
vi.mock('./image-compress', () => ({ compressImage: mocks.compressImage }))

import { uploadImageWithMeta } from './aws'

const UPLOAD_URL = 'https://test-bucket.example/abc.webp?X-Amz-Signature=1'

describe('uploadImageWithMeta', () => {
  beforeEach(() => {
    mocks.get.mockResolvedValue({ data: { uploadURL: UPLOAD_URL } })
    mocks.put.mockResolvedValue({})
  })

  it('asks for a URL signed for the exact size of the compressed file', async () => {
    const original = new File(['x'.repeat(5000)], 'photo.png', { type: 'image/png' })
    const compressed = new File(['y'.repeat(1200)], 'photo.webp', { type: 'image/webp' })
    mocks.compressImage.mockResolvedValue({ file: compressed, width: 800, height: 600 })

    const result = await uploadImageWithMeta(original)

    expect(mocks.get).toHaveBeenCalledWith('/get-upload-url?type=image%2Fwebp&size=1200')
    expect(mocks.put).toHaveBeenCalledWith(expect.objectContaining({ method: 'PUT', url: UPLOAD_URL, data: compressed }))
    expect(result).toEqual({ url: 'https://test-bucket.example/abc.webp', width: 800, height: 600 })
  })

  it('sends the original size when the file is uploaded as it is', async () => {
    const file = new File(['z'.repeat(321)], 'diagram.png', { type: 'image/png' })

    await uploadImageWithMeta(file, { compress: false })

    expect(mocks.compressImage).not.toHaveBeenCalled()
    expect(mocks.get).toHaveBeenCalledWith('/get-upload-url?type=image%2Fpng&size=321')
  })
})
