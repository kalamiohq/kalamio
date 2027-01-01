import { lazy } from 'react';
import {
    isReloadPending,
    loadChunkWithReload,
    resetReloadPending,
} from './chunk-reload';

const RELOAD_TIMEOUT_MS = 10000;

export const lazyWithReload = (importer) =>
    lazy(() =>
        loadChunkWithReload(importer).catch((error) => {
            if (isReloadPending()) {
                return new Promise((_, reject) => {
                    window.setTimeout(() => {
                        resetReloadPending();
                        reject(error);
                    }, RELOAD_TIMEOUT_MS);
                });
            }

            throw error;
        })
    );