
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    reloadOnce,
    clearChunkReloadFlag,
} from './chunk-reload';

describe('chunk-reload', () => {
    const reload = vi.fn();

    beforeEach(() => {
        sessionStorage.clear();
        reload.mockClear();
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

    it('clears the reload flag after a successful page load', () => {
        reloadOnce(reload);

        clearChunkReloadFlag();

        expect(reloadOnce(reload)).toBe(true);
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('does not reload if sessionStorage is unavailable', () => {
        const getItemSpy = vi
            .spyOn(Storage.prototype, 'getItem')
            .mockImplementation(() => {
                throw new Error('Storage unavailable');
            });

        expect(reloadOnce(reload)).toBe(false);
        expect(reload).not.toHaveBeenCalled();

        getItemSpy.mockRestore();
    });
});
