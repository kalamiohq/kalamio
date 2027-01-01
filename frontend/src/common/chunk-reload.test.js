import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    reloadOnce,
    loadChunkWithReload,
    registerChunkReloadListener,
    isReloadPending,
} from './chunk-reload';
const RELOAD_KEY = 'kalamio:chunk-reload-attempted';
const RELOAD_COOLDOWN_MS = 10 * 60 * 1000;

describe('chunk-reload', () => {
    const reload = vi.fn();

    beforeEach(() => {
        sessionStorage.clear();
        reload.mockClear();
        vi.restoreAllMocks();
    });

    it('reloads the page and stores the timestamp on the first failure', () => {
        vi.spyOn(Date, 'now').mockReturnValue(1000000);

        expect(reloadOnce(reload)).toBe(true);
        expect(reload).toHaveBeenCalledTimes(1);

        expect(sessionStorage.getItem(RELOAD_KEY)).toBe('1000000');
    });
       it('clears pending reload when the browser goes offline', () => {
        vi.spyOn(navigator, 'onLine', 'get')
            .mockReturnValueOnce(true)
            .mockReturnValue(false);

        expect(reloadOnce(reload)).toBe(true);
        expect(isReloadPending()).toBe(true);

        expect(reloadOnce(reload)).toBe(false);
        expect(isReloadPending()).toBe(false);

        expect(reload).toHaveBeenCalledTimes(1);
    });
    it('does not reload again within the cooldown period', () => {
        const now = vi.spyOn(Date, 'now').mockReturnValue(1000000);

        reloadOnce(reload);

        now.mockReturnValue(1000000 + RELOAD_COOLDOWN_MS - 1);

        expect(reloadOnce(reload)).toBe(false);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('allows another reload after the cooldown expires', () => {
        const now = vi.spyOn(Date, 'now').mockReturnValue(1000000);

        reloadOnce(reload);

        now.mockReturnValue(1000000 + RELOAD_COOLDOWN_MS);

        expect(reloadOnce(reload)).toBe(true);
        expect(reload).toHaveBeenCalledTimes(2);

        expect(sessionStorage.getItem(RELOAD_KEY)).toBe(
            String(1000000 + RELOAD_COOLDOWN_MS)
        );
    });

    it('allows reload when the stored timestamp is invalid', () => {
        sessionStorage.setItem(RELOAD_KEY, 'invalid-timestamp');

        expect(reloadOnce(reload)).toBe(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('allows recovery from the previous boolean flag format', () => {
        sessionStorage.setItem(RELOAD_KEY, 'true');

        expect(reloadOnce(reload)).toBe(true);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does not clear the cooldown after an unrelated successful import', async () => {
        const now = vi.spyOn(Date, 'now').mockReturnValue(1000000);

        reloadOnce(reload);

        const module = { default: 'test-module' };

        await expect(
            loadChunkWithReload(() => Promise.resolve(module))
        ).resolves.toBe(module);

        expect(sessionStorage.getItem(RELOAD_KEY)).toBe('1000000');

        now.mockReturnValue(1001000);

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

    it('does not set the reload timestamp after a successful import', async () => {
        const module = { default: 'test-module' };

        await expect(
            loadChunkWithReload(() => Promise.resolve(module))
        ).resolves.toBe(module);

        expect(sessionStorage.getItem(RELOAD_KEY)).toBeNull();
        expect(reload).not.toHaveBeenCalled();
    });

    it('preserves the timestamp when a lazy chunk import fails', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(1000000);

        const importError = new Error('Failed to load chunk');
        const cleanup = registerChunkReloadListener(reload);

        try {
            window.dispatchEvent(new Event('vite:preloadError'));

            expect(reload).toHaveBeenCalledTimes(1);

            const failedImport = loadChunkWithReload(
                () => Promise.reject(importError)
            );

            await expect(failedImport).rejects.toThrow(
                'Failed to load chunk'
            );

            expect(sessionStorage.getItem(RELOAD_KEY)).toBe('1000000');
        } finally {
            cleanup();
        }
    });

    it('does not reload again after repeated chunk failures within the cooldown', async () => {
        vi.spyOn(Date, 'now').mockReturnValue(1000000);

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

            expect(sessionStorage.getItem(RELOAD_KEY)).toBe('1000000');
            expect(reload).toHaveBeenCalledTimes(1);
        } finally {
            cleanup();
        }
    });
});
