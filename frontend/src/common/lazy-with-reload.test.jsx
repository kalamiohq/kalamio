import { act, render, screen, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';

import ErrorBoundary from '../components/error-boundary.component';
import { registerChunkReloadListener } from './chunk-reload';
import { lazyWithReload } from './lazy-with-reload';

describe('lazyWithReload integration', () => {
    const reload = vi.fn();

    beforeEach(() => {
        sessionStorage.clear();
        reload.mockClear();
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

   it('shows the error screen when a reload was already attempted in a previous page load', async () => {
    sessionStorage.setItem(
        'kalamio:chunk-reload-attempted',
        String(Date.now())
    );

        const FailedPage = lazyWithReload(() =>
            Promise.reject(new Error('Chunk failed again'))
        );

        render(
            <ErrorBoundary>
                <Suspense fallback={<div>Loading...</div>}>
                    <FailedPage />
                </Suspense>
            </ErrorBoundary>
        );

        expect(
            await screen.findByText('Something went wrong')
        ).toBeInTheDocument();

        expect(reload).not.toHaveBeenCalled();
    });

  it('keeps the page loading while the first reload is pending', async () => {
    const reloadTimestamp = 1800000000000;
    vi.spyOn(Date, 'now').mockReturnValue(reloadTimestamp);

    const unregister = registerChunkReloadListener(reload);

    try {
        const FailedPage = lazyWithReload(() => {
            window.dispatchEvent(new Event('vite:preloadError'));

            return Promise.reject(new Error('First chunk failure'));
        });

            render(
                <ErrorBoundary>
                    <Suspense fallback={<div>Loading...</div>}>
                        <FailedPage />
                    </Suspense>
                </ErrorBoundary>
            );

            await waitFor(() => {
                expect(reload).toHaveBeenCalledTimes(1);
            });

            expect(screen.getByText('Loading...')).toBeInTheDocument();

            expect(
                screen.queryByText('Something went wrong')
            ).not.toBeInTheDocument();

            expect(
                sessionStorage.getItem('kalamio:chunk-reload-attempted')
           ).toBe(String(reloadTimestamp));
        } finally {
            unregister();
        }
    });

    it('shows the error screen when the reload does not complete', async () => {
        vi.useFakeTimers();
         const reloadTimestamp = 1800000000000;
         vi.spyOn(Date, 'now').mockReturnValue(reloadTimestamp);

        const unregister = registerChunkReloadListener(reload);

        try {
            const FailedPage = lazyWithReload(() => {
                window.dispatchEvent(new Event('vite:preloadError'));

                return Promise.reject(new Error('Chunk reload cancelled'));
            });

            render(
                <ErrorBoundary>
                    <Suspense fallback={<div>Loading...</div>}>
                        <FailedPage />
                    </Suspense>
                </ErrorBoundary>
            );

            expect(screen.getByText('Loading...')).toBeInTheDocument();
            const storedTimestamp = sessionStorage.getItem(
    'kalamio:chunk-reload-attempted'
);
            
expect(storedTimestamp).toBe(String(reloadTimestamp));

            await act(async () => {
                await vi.advanceTimersByTimeAsync(10000);
            });

            expect(
                screen.getByText('Something went wrong')
            ).toBeInTheDocument();

            expect(reload).toHaveBeenCalledTimes(1);

           expect(
    sessionStorage.getItem('kalamio:chunk-reload-attempted')
).toBe(storedTimestamp);
} finally {
    unregister();
}
    });
});
