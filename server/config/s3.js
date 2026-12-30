import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { nanoid } from 'nanoid';

const BUCKET = process.env.AWS_BUCKET || 'blog-app-82817';
const REGION = process.env.AWS_REGION || 'ap-south-1';
// Optional S3-compatible endpoint (e.g. MinIO from docker-compose.yml for local dev).
// Unset = real AWS S3. Such servers use path-style URLs: <endpoint>/<bucket>/<key>.
const S3_ENDPOINT = (process.env.S3_ENDPOINT || '').replace(/\/+$/, '');
const S3_ORIGIN = S3_ENDPOINT
    ? `${S3_ENDPOINT}/${BUCKET}`
    : `https://${BUCKET}.s3.${REGION}.amazonaws.com`;
// Optional browser-facing base when S3_ENDPOINT is only reachable inside the container
// (e.g. "/" via Vite's proxy in Codespaces). Rewrites returned upload/seeded URLs while
// keeping S3Client pointed at S3_ENDPOINT so presigned Host signatures stay valid.
const RAW_PUBLIC_ENDPOINT = process.env.S3_PUBLIC_ENDPOINT;
const HAS_S3_PUBLIC = Boolean(RAW_PUBLIC_ENDPOINT);
const S3_PUBLIC_ENDPOINT = RAW_PUBLIC_ENDPOINT === '/'
    ? ''
    : (RAW_PUBLIC_ENDPOINT || '').replace(/\/+$/, '');
const S3_PUBLIC_ORIGIN = HAS_S3_PUBLIC ? `${S3_PUBLIC_ENDPOINT}/${BUCKET}` : '';
const CDN_DOMAIN = (process.env.CDN_DOMAIN || '').replace(/\/+$/, '');

// AWS SDK v3 — modular client (replaces deprecated aws-sdk v2)
const s3 = new S3Client({
    region: REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
    ...(S3_ENDPOINT && { endpoint: S3_ENDPOINT, forcePathStyle: true }),
});

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * A presigned PUT for one new image. `size` is the exact number of bytes the client will send.
 * It's signed into the URL as Content-Length, so storage rejects an upload of any other size;
 * callers check it against MAX_UPLOAD_BYTES first.
 */
export const generateUploadURL = async (mimeType = 'image/jpeg', size) => {
    if (!Number.isInteger(size) || size < 1 || size > MAX_UPLOAD_BYTES) {
        throw new RangeError(`Upload size must be 1 to ${MAX_UPLOAD_BYTES} bytes`);
    }
    const date = new Date();
    // Safely extract extension from mime type (e.g. "image/png" -> "png")
    const ext = mimeType.split('/')[1] || 'jpeg';
    const imageName = `${nanoid()}-${date.getTime()}.${ext}`;

    const command = new PutObjectCommand({
        Bucket: BUCKET,
        Key: imageName,
        ContentType: mimeType,
        // The key is unique per upload (nanoid + timestamp), so the bytes at this URL
        // never change → cache for a year and skip revalidation entirely. This is
        // SIGNED into the presigned URL, so the client's PUT MUST send a matching
        // `Cache-Control` header (see frontend common/aws.jsx) or S3 returns 403.
        CacheControl: 'public, max-age=31536000, immutable',
        ContentLength: size,
    });

    return await getSignedUrl(s3, command, {
        expiresIn: 1000,
        // Sign the Content-Length above, so storage only accepts an upload of exactly that size.
        signableHeaders: new Set(['content-length']),
    });
};

/**
 * Rewrites an S3_ENDPOINT-prefixed URL to S3_PUBLIC_ENDPOINT when configured.
 * No-op when S3_PUBLIC_ENDPOINT is unset.
 */
export const toPublicS3Url = (url) => {
    if (!HAS_S3_PUBLIC || !S3_ENDPOINT || typeof url !== 'string') return url;
    return url.startsWith(`${S3_ENDPOINT}/`) || url === S3_ENDPOINT
        ? S3_PUBLIC_ENDPOINT + url.slice(S3_ENDPOINT.length)
        : url;
};

const isPathStyleUrl = (url) =>
    (S3_ENDPOINT && url.startsWith(`${S3_ORIGIN}/`)) ||
    (HAS_S3_PUBLIC && url.startsWith(`${S3_PUBLIC_ORIGIN}/`));

/**
 * Extracts the S3 object key from a full S3 URL.
 * e.g. "https://blog-app-82817.s3.ap-south-1.amazonaws.com/abc123.jpeg" → "abc123.jpeg"
 *      "http://localhost:9000/kalamio-dev/abc123.jpeg" (S3_ENDPOINT) → "abc123.jpeg"
 */
const extractKeyFromUrl = (url) => {
    try {
        const parsed = url.startsWith('/') && !url.startsWith('//')
            ? new URL(url, 'https://example.invalid')
            : new URL(url);
        // Remove leading slash from pathname
        const path = decodeURIComponent(parsed.pathname.slice(1));
        // Path-style URLs carry the bucket as the first segment
        return isPathStyleUrl(url) ? path.slice(BUCKET.length + 1) : path;
    } catch {
        return null;
    }
};

/**
 * SSRF guard for the image proxy: return the object key ONLY if `url` points at our own
 * bucket (raw S3 origin or the CDN host that fronts it), else null. Prevents the proxy from
 * being coerced into fetching arbitrary URLs.
 */
export const keyForOwnedUrl = (url) => {
    if (typeof url !== 'string') return null;
    const owned = url.startsWith(`${S3_ORIGIN}/`) ||
        (HAS_S3_PUBLIC && url.startsWith(`${S3_PUBLIC_ORIGIN}/`)) ||
        (CDN_DOMAIN && url.startsWith(`${CDN_DOMAIN}/`));
    return owned ? extractKeyFromUrl(url) : null;
};

/**
 * Fetch an object from our bucket as a stream, for the same-origin image proxy.
 * Response carries `.Body` (a Node Readable) and `.ContentType`.
 */
export const getObjectStream = (key) =>
    s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));

/**
 * Deletes a single image from S3 by its full URL.
 * Silently logs errors (non-blocking — blog deletion should succeed even if S3 cleanup fails).
 */
export const deleteFromS3 = async (imageUrl) => {
    const key = extractKeyFromUrl(imageUrl);
    if (!key) return;

    try {
        await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
        console.log(`🗑️  S3 deleted: ${key}`);
    } catch (err) {
        console.error(`⚠️  S3 delete failed for ${key}:`, err.message);
    }
};

/**
 * Deletes multiple images from S3 in a single batch request.
 * Accepts an array of full S3 URLs.
 */
export const deleteMultipleFromS3 = async (imageUrls) => {
    const keys = imageUrls
        .map(extractKeyFromUrl)
        .filter(Boolean);

    if (keys.length === 0) return;

    try {
        await s3.send(new DeleteObjectsCommand({
            Bucket: BUCKET,
            Delete: {
                Objects: keys.map(Key => ({ Key })),
                Quiet: true,
            },
        }));
        console.log(`🗑️  S3 batch deleted ${keys.length} image(s)`);
    } catch (err) {
        console.error(`⚠️  S3 batch delete failed:`, err.message);
    }
};
