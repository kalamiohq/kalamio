import { act, cleanup, render, screen } from '@testing-library/react';
import toast, { Toaster } from 'react-hot-toast';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { toastOptions } from './toastOptions';

describe('theme-aware toast options', () => {
    beforeAll(() => {
        vi.stubGlobal('matchMedia', vi.fn((query) => ({
            matches: false,
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        })));
    });

    afterEach(() => {
        act(() => toast.remove());
        cleanup();
        document.documentElement.removeAttribute('data-theme');
    });

    afterAll(() => {
        vi.unstubAllGlobals();
    });

    it('renders token-based toast styles before and after a theme change', async () => {
        render(<Toaster position="top-center" toastOptions={toastOptions} />);

        act(() => {
            toast.success('Theme-aware toast');
        });

        const message = await screen.findByText('Theme-aware toast');
        const status = message.closest('[role="status"]');
        const toastElement = status.parentElement || status;
        const expectedStyles = [
            'background: rgb(var(--c-surface))',
            'color: rgb(var(--c-black))',
            'border: 1px solid rgb(var(--c-border))',
            'box-shadow: var(--shadow-lg)',
        ];
        const expectTokenStyles = () => {
            const inlineStyle = toastElement.getAttribute('style') || '';
            expectedStyles.forEach((style) => expect(inlineStyle).toContain(style));
        };

        expectTokenStyles();
        expect(document.documentElement).not.toHaveAttribute('data-theme');

        document.documentElement.setAttribute('data-theme', 'light');

        expect(document.documentElement).toHaveAttribute('data-theme', 'light');
        expectTokenStyles();
    });
});
