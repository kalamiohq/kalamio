import { lazy } from 'react';
import { isReloadPending, loadChunkWithReload } from './chunk-reload';

export const lazyWithReload = (importer) =>
    lazy(() =>
        loadChunkWithReload(importer).catch((error) => {
            if (isReloadPending()) {
                return new Promise(() => {});
            }

            throw error;
        })
    );