
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    reloadOnce,
    loadChunkWithReload,
    registerChunkReloadListener,
} from './chunk-reload';

describe('chunk-reload', () => {
    const reload = vi.fn();

    beforeEach(() => {
        sessionStorage.clear();
        reload.mockClear();
        vi.restoreAllMocks();
    });

    it('reloads the page on the first failed chunk load', () => {
        expect(reloadOnce(reload)).toBe(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does not reload more than once in the same session', () => {
        reloadOnce(reload);

        expect(reloadOnce(reload)).toBe(false);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('keeps the reload flag after an unrelated successful lazy chunk import', async () => {
        reloadOnce(reload);

        const module = { default: 'test-module' };

        await expect(
            loadChunkWithReload(() => Promise.resolve(module))
        ).resolves.toBe(module);

        expect(
            sessionStorage.getItem('kalamio:chunk-reload-attempted')
        ).toBe('true');

        expect(reloadOnce(reload)).toBe(false);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does not reload if sessionStorage is unavailable', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
            throw new Error('Storage unavailable');
        });

        expect(reloadOnce(reload)).toBe(false);
        expect(reload).not.toHaveBeenCalled();
    });

    it('does not set the reload flag after a successful lazy chunk import', async () => {
        const module = { default: 'test-module' };

        await expect(
            loadChunkWithReload(() => Promise.resolve(module))
        ).resolves.toBe(module);

        expect(
            sessionStorage.getItem('kalamio:chunk-reload-attempted')
        ).toBeNull();

        expect(reload).not.toHaveBeenCalled();
    });

    it('keeps the reload flag set when a lazy chunk import fails', async () => {
        const importError = new Error('Failed to load chunk');
        const cleanup = registerChunkReloadListener(reload);

        try {
            window.dispatchEvent(new Event('vite:preloadError'));
            expect(reload).toHaveBeenCalledTimes(1);

            const failedImport = loadChunkWithReload(
                () => Promise.reject(importError)
            );

            await expect(failedImport).rejects.toThrow('Failed to load chunk');

            expect(
                sessionStorage.getItem('kalamio:chunk-reload-attempted')
            ).toBe('true');
        } finally {
            cleanup();
        }
    });

    it('does not reload again after a repeated chunk failure', async () => {
        const cleanup = registerChunkReloadListener(reload);

        try {
            window.dispatchEvent(new Event('vite:preloadError'));

            await expect(
                loadChunkWithReload(() =>
                    Promise.reject(new Error('Chunk failed'))
                )
            ).rejects.toThrow('Chunk failed');

            await expect(
                loadChunkWithReload(() =>
                    Promise.reject(new Error('Chunk failed again'))
                )
            ).rejects.toThrow('Chunk failed again');

            expect(
                sessionStorage.getItem('kalamio:chunk-reload-attempted')
            ).toBe('true');

            expect(reload).toHaveBeenCalledTimes(1);
        } finally {
            cleanup();
        }
    });
});
