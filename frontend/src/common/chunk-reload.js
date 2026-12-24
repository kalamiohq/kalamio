const CHUNK_RELOAD_KEY = 'kalamio:chunk-reload-attempted';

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

    reload();
    return true;
};

export const clearChunkReloadFlag = () => {
    try {
        window.sessionStorage.removeItem(CHUNK_RELOAD_KEY);
    } catch {
        // Ignore storage errors.
    }
};