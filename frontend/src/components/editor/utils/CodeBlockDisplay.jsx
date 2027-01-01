import { useCallback } from 'react';
import toast from 'react-hot-toast';
import Icon from '../../Icon';
import { LANGUAGES } from './code-languages';

const LANGUAGE_LABELS = new Map(LANGUAGES.map((l) => [l.value, l.label]));

const CodeBlockDisplay = ({ lang, code, highlightedHtml }) => {
    const label = lang ? (LANGUAGE_LABELS.get(lang.toLowerCase()) || lang) : '';

    const handleCopy = useCallback(async () => {
        if (!navigator.clipboard?.writeText) {
            toast.error('Failed to copy.');
            return;
        }
        try {
            await navigator.clipboard.writeText(code);
            toast.success('Copied');
        } catch {
            toast.error('Failed to copy.');
        }
    }, [code]);

    return (
        <div className="code-block-node-view">
            <div className="code-block-node-view__header">
                <span className="text-xs font-medium text-dark-grey">
                    {label}
                </span>
                <button
                    type="button"
                    className="code-block-node-view__copy-btn"
                    onClick={handleCopy}
                    title="Copy code"
                    aria-label="Copy code"
                >
                    <Icon name="content_copy" className="text-sm" />
                    <span>Copy</span>
                </button>
            </div>
            <pre className="code-block">
                <code
                    className={lang ? `language-${lang}` : undefined}
                    dangerouslySetInnerHTML={{ __html: highlightedHtml }}
                />
            </pre>
        </div>
    );
};

export default CodeBlockDisplay;
