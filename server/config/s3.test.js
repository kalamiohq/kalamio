import { describe, it, expect, vi, beforeEach } from 'vitest'

const sendMock = vi.fn()
const getSignedUrlMock = vi.fn()

vi.mock('@aws-sdk/client-s3', () => {
    class S3Client {
        constructor(config) {
            this.config = config
        }
        send(cmd) {
            return sendMock(cmd)
        }
    }
    class PutObjectCommand {
        constructor(input) {
            this.input = input
        }
    }
    class GetObjectCommand {
        constructor(input) {
            this.input = input
        }
    }
    class DeleteObjectCommand {
        constructor(input) {
            this.input = input
        }
    }
    class DeleteObjectsCommand {
        constructor(input) {
            this.input = input
        }
    }
    return { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, DeleteObjectsCommand }
})

vi.mock('@aws-sdk/s3-request-presigner', () => ({
    getSignedUrl: (...args) => getSignedUrlMock(...args),
}))

const loadS3 = async (env = {}) => {
    vi.resetModules()
    const prev = {
        S3_ENDPOINT: process.env.S3_ENDPOINT,
        S3_PUBLIC_ENDPOINT: process.env.S3_PUBLIC_ENDPOINT,
        AWS_BUCKET: process.env.AWS_BUCKET,
        AWS_REGION: process.env.AWS_REGION,
        CDN_DOMAIN: process.env.CDN_DOMAIN,
    }
    Object.assign(process.env, {
        S3_ENDPOINT: 'http://localhost:9000',
        AWS_BUCKET: 'kalamio-dev',
        AWS_REGION: 'us-east-1',
        CDN_DOMAIN: '',
        ...env,
    })
    if (env.S3_PUBLIC_ENDPOINT === undefined) delete process.env.S3_PUBLIC_ENDPOINT
    try {
        return await import('./s3.js')
    } finally {
        for (const [k, v] of Object.entries(prev)) {
            if (v === undefined) delete process.env[k]
            else process.env[k] = v
        }
    }
}

describe('s3 config', () => {
    beforeEach(() => {
        sendMock.mockReset()
        getSignedUrlMock.mockReset()
    })

    it('leaves URLs unchanged when S3_PUBLIC_ENDPOINT is unset', async () => {
        const { toPublicS3Url, keyForOwnedUrl } = await loadS3()
        const url = 'http://localhost:9000/kalamio-dev/banner.png?X-Amz-Signature=abc'
        expect(toPublicS3Url(url)).toBe(url)
        expect(keyForOwnedUrl('http://localhost:9000/kalamio-dev/banner.png')).toBe('banner.png')
        expect(keyForOwnedUrl('/kalamio-dev/banner.png')).toBeNull()
    })

    it('rewrites internal S3 URLs to relative paths when S3_PUBLIC_ENDPOINT=/', async () => {
        const { toPublicS3Url, keyForOwnedUrl, deleteFromS3 } = await loadS3({ S3_PUBLIC_ENDPOINT: '/' })
        expect(toPublicS3Url('http://localhost:9000/kalamio-dev/img.webp?sig=1')).toBe('/kalamio-dev/img.webp?sig=1')
        expect(toPublicS3Url('https://other.example.com/kalamio-dev/img.webp')).toBe('https://other.example.com/kalamio-dev/img.webp')

        expect(keyForOwnedUrl('/kalamio-dev/img.webp')).toBe('img.webp')
        expect(keyForOwnedUrl('http://localhost:9000/kalamio-dev/img.webp')).toBe('img.webp')
        expect(keyForOwnedUrl('//evil.com/kalamio-dev/img.webp')).toBeNull()
        expect(keyForOwnedUrl('/kalamio-dev-other/img.webp')).toBeNull()

        sendMock.mockResolvedValue({})
        await deleteFromS3('/kalamio-dev/img.webp')
        expect(sendMock).toHaveBeenCalledOnce()
        expect(sendMock.mock.calls[0][0].input).toEqual({ Bucket: 'kalamio-dev', Key: 'img.webp' })
    })

    it('signs the exact server-validated upload length', async () => {
        const { generateUploadURL, MAX_FILE_SIZE } = await loadS3()
        getSignedUrlMock.mockResolvedValue('https://storage.test/signed')

        await generateUploadURL('image/jpeg', MAX_FILE_SIZE)

        expect(getSignedUrlMock).toHaveBeenCalledOnce()
        expect(getSignedUrlMock.mock.calls[0][1].input).toMatchObject({
            ContentType: 'image/jpeg',
            ContentLength: MAX_FILE_SIZE,
        })
        expect(getSignedUrlMock.mock.calls[0][2].signableHeaders).toContain('content-length')
    })

    it('refuses to sign an invalid upload length', async () => {
        const { generateUploadURL, MAX_FILE_SIZE } = await loadS3()
        await expect(generateUploadURL('image/jpeg', MAX_FILE_SIZE + 1)).rejects.toThrow('Invalid upload size')
        expect(getSignedUrlMock).not.toHaveBeenCalled()
    })

    it('rewrites internal S3 URLs to a custom public origin when S3_PUBLIC_ENDPOINT is an HTTPS URL', async () => {
        const { toPublicS3Url, keyForOwnedUrl } = await loadS3({
            S3_PUBLIC_ENDPOINT: 'https://demo-9000.app.github.dev/',
        })
        expect(toPublicS3Url('http://localhost:9000/kalamio-dev/pic.png')).toBe(
            'https://demo-9000.app.github.dev/kalamio-dev/pic.png',
        )
        expect(keyForOwnedUrl('https://demo-9000.app.github.dev/kalamio-dev/pic.png')).toBe('pic.png')
    })
})
