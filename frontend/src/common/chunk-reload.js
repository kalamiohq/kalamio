const CHUNK_RELOAD_KEY = 'kalamio:chunk-reload-attempted';

let reloadPending = false;

export const reloadPage = () => {
    window.location.reload();
};

export const reloadOnce = (reload = reloadPage) => {
    try {
        if (window.sessionStorage.getItem(CHUNK_RELOAD_KEY) === 'true') {
            return false;
        }

        window.sessionStorage.setItem(CHUNK_RELOAD_KEY, 'true');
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