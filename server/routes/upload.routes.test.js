import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';

vi.mock('../config/s3.js', () => ({
    MAX_FILE_SIZE: 5 * 1024 * 1024,
    generateUploadURL: vi.fn(),
    keyForOwnedUrl: vi.fn(),
    getObjectStream: vi.fn(),
    toPublicS3Url: vi.fn(url => url),
}));

import { generateUploadURL } from '../config/s3.js';
import uploadRoutes from './upload.routes.js';

const app = express().use('/api/v1', uploadRoutes);
const MAX_UPLOAD_SIZE = 5 * 1024 * 1024;

describe('GET /get-upload-url', () => {
    let token;

    beforeAll(() => {
        process.env.JWT_ACCESS_SECRET = 'test-access-secret';
        token = jwt.sign({ id: 'writer-1' }, process.env.JWT_ACCESS_SECRET);
    });

    beforeEach(() => {
        vi.clearAllMocks();
        generateUploadURL.mockResolvedValue('https://storage.test/signed');
    });

    const getUpload = (size, { auth = true, type = 'image/jpeg' } = {}) => {
        const req = request(app).get('/api/v1/get-upload-url').query({ type, size });
        if (auth) req.set('Authorization', `Bearer ${token}`);
        return req;
    };

    it('rejects unauthenticated requests', async () => {
        const res = await getUpload(MAX_UPLOAD_SIZE, { auth: false });
        expect(res.status).toBe(401);
        expect(generateUploadURL).not.toHaveBeenCalled();
    });

    it('accepts a file below the 5 MiB limit and signs its exact size', async () => {
        const size = MAX_UPLOAD_SIZE - 1;
        const res = await getUpload(size);
        expect(res.status).toBe(200);
        expect(generateUploadURL).toHaveBeenCalledWith('image/jpeg', size);
    });

    it('accepts a file exactly at the 5 MiB limit', async () => {
        const res = await getUpload(MAX_UPLOAD_SIZE);
        expect(res.status).toBe(200);
        expect(generateUploadURL).toHaveBeenCalledWith('image/jpeg', MAX_UPLOAD_SIZE);
    });

    it('rejects a file above the limit before creating a signed URL', async () => {
        const res = await getUpload(MAX_UPLOAD_SIZE + 1);
        expect(res.status).toBe(400);
        expect(generateUploadURL).not.toHaveBeenCalled();
    });

    it('rejects a missing file size', async () => {
        const res = await getUpload(undefined);
        expect(res.status).toBe(400);
        expect(generateUploadURL).not.toHaveBeenCalled();
    });

    it.each(['0', '-1', 'not-a-size', '1.5'])('rejects invalid content length %s', async (size) => {
        const res = await getUpload(size);
        expect(res.status).toBe(400);
        expect(generateUploadURL).not.toHaveBeenCalled();
    });

    it('preserves the allowed MIME type check', async () => {
        const res = await getUpload(1024, { type: 'text/html' });
        expect(res.status).toBe(400);
        expect(generateUploadURL).not.toHaveBeenCalled();
    });
});
