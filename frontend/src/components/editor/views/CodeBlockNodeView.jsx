import { memo, useCallback } from 'react';
import { NodeViewWrapper, NodeViewContent } from '@tiptap/react';
import toast from 'react-hot-toast';
import Icon from '../../Icon';
import { LANGUAGES } from '../utils/code-languages';

const CodeBlockNodeView = memo(({ node, updateAttributes, extension }) => {
  const currentLang = node.attrs.language || 'plaintext';

  const handleLanguageChange = useCallback(
    (e) => {
      updateAttributes({ language: e.target.value });
    },
    [updateAttributes]
  );

  const handleCopyCode = useCallback(() => {
    const codeText = node.textContent;
    navigator.clipboard.writeText(codeText).then(
      () => toast.success('Copied'),
      () => toast.error('Failed to copy.')
    );
  }, [node]);

  return (
    <NodeViewWrapper className="code-block-node-view">
      <div className="code-block-node-view__header">
        <select
          className="code-block-node-view__lang-select"
          value={currentLang}
          onChange={handleLanguageChange}
          contentEditable={false}
          aria-label="Code language"
        >
          {LANGUAGES.map((lang) => (
            <option key={lang.value} value={lang.value}>
              {lang.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="code-block-node-view__copy-btn"
          onClick={handleCopyCode}
          title="Copy code"
          aria-label="Copy code"
          contentEditable={false}
        >
          <Icon name="content_copy" className="text-sm" />
          <span>Copy</span>
        </button>
      </div>
      <pre className="code-block-node-view__pre">
        <NodeViewContent as="code" className={`language-${currentLang}`} />
      </pre>
    </NodeViewWrapper>
  );
});

CodeBlockNodeView.displayName = 'CodeBlockNodeView';

export default CodeBlockNodeView;
