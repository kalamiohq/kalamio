import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('axios', () => ({ default: vi.fn() }));
vi.mock('./api', () => ({ default: { get: vi.fn() } }));
vi.mock('./image-compress', () => ({ compressImage: vi.fn() }));

import axios from 'axios';
import api from './api';
import { compressImage } from './image-compress';
import { uploadImageWithMeta } from './aws';

describe('uploadImageWithMeta', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        api.get.mockResolvedValue({ data: { uploadURL: 'https://storage.test/image?signature=one' } });
        axios.mockResolvedValue({});
    });

    it('sends the exact uploaded byte size when requesting a presigned URL', async () => {
        const file = new File([new Uint8Array(1234)], 'image.jpg', { type: 'image/jpeg' });
        compressImage.mockResolvedValue({ file, width: 20, height: 10 });

        await expect(uploadImageWithMeta(file)).resolves.toEqual({
            url: 'https://storage.test/image',
            width: 20,
            height: 10,
        });
        expect(api.get).toHaveBeenCalledWith('/get-upload-url?type=image%2Fjpeg&size=1234');
        expect(axios).toHaveBeenCalledWith(expect.objectContaining({ method: 'PUT', data: file }));
    });
});
