const CHUNK_RELOAD_KEY = 'kalamio:chunk-reload-attempted';
const RELOAD_COOLDOWN_MS = 10 * 60 * 1000;

let reloadPending = false;

export const reloadPage = () => {
    window.location.reload();
};
export const reloadOnce = (reload = reloadPage) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        reloadPending = false;
        return false;
    }

    const now = Date.now();

    try {
        const lastReload = Number(
            window.sessionStorage.getItem(CHUNK_RELOAD_KEY)
        );

        if (
            Number.isFinite(lastReload) &&
            lastReload > 0 &&
            now >= lastReload &&
            now - lastReload < RELOAD_COOLDOWN_MS
        ) {
            return false;
        }

        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
    } catch {
        return false;
    }

    reloadPending = true;
    reload();
    return true;
};

export const isReloadPending = () => reloadPending;

export const resetReloadPending = () => {
    reloadPending = false;
};

export const loadChunkWithReload = (importer) =>
    importer().catch((error) => {
        reloadOnce();
        throw error;
    });

export const registerChunkReloadListener = (reload = reloadPage) => {
    const handlePreloadError = () => {
        reloadOnce(reload);
    };

    window.addEventListener('vite:preloadError', handlePreloadError);

    return () => {
        window.removeEventListener('vite:preloadError', handlePreloadError);
    };
};
