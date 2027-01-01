import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import toast from 'react-hot-toast';
import CodeBlockDisplay from './CodeBlockDisplay';

vi.mock('react-hot-toast', () => ({
    default: {
        success: vi.fn(),
        error: vi.fn(),
    },
}));

describe('CodeBlockDisplay', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('renders the display language name and copies plain code text', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.assign(navigator, { clipboard: { writeText } });

        render(
            <CodeBlockDisplay
                lang="javascript"
                code="const x = 1;"
                highlightedHtml='<span class="hljs-keyword">const</span> x = 1;'
            />
        );

        expect(screen.getByText('JavaScript')).toBeInTheDocument();
        expect(screen.queryByText('javascript')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

        await waitFor(() => {
            expect(writeText).toHaveBeenCalledWith('const x = 1;');
            expect(toast.success).toHaveBeenCalledWith('Copied');
        });
    });

    it('renders copy button without a label when no language is set', () => {
        render(
            <CodeBlockDisplay
                lang=""
                code="plain text"
                highlightedHtml="plain text"
            />
        );

        expect(screen.getByRole('button', { name: 'Copy code' })).toBeInTheDocument();
        expect(screen.getByText('plain text')).toBeInTheDocument();
    });

    it('shows an error toast when copying fails', async () => {
        const writeText = vi.fn().mockRejectedValue(new Error('denied'));
        Object.assign(navigator, { clipboard: { writeText } });

        render(
            <CodeBlockDisplay
                lang="python"
                code="print(1)"
                highlightedHtml="print(1)"
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledWith('Failed to copy.');
        });
    });

    it('shows an error toast when the Clipboard API is unavailable', async () => {
        Object.assign(navigator, { clipboard: undefined });

        render(
            <CodeBlockDisplay
                lang="javascript"
                code="const y = 2;"
                highlightedHtml="const y = 2;"
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));

        await waitFor(() => {
            expect(toast.error).toHaveBeenCalledWith('Failed to copy.');
        });
    });
});
