import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import { useEditor } from '@tiptap/react';
import TiptapEditor from './TiptapEditor';
import HeadingSelect from './HeadingSelect';
import { getExtensions } from './extensions';

vi.mock('@tiptap/react', async (importOriginal) => ({
  ...(await importOriginal()),
  useEditor: vi.fn(() => null),
  EditorContent: () => null,
}));
vi.mock('./EditorToolbar', () => ({ default: () => null }));
vi.mock('./BubbleMenuComponent', () => ({ default: () => null }));
vi.mock('./BlockHandle', () => ({ default: () => null }));
vi.mock('./EditorStats', () => ({ default: () => null }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const editorOptions = (content) => {
  render(<TiptapEditor content={content} />);
  return useEditor.mock.calls.at(-1)[0];
};
const headingExtensions = () => getExtensions().filter((extension) =>
  ['starterKit', 'markdownHeadingShortcut', 'legacyHeadingAppearance'].includes(extension.name));

describe('article editor heading entry points', () => {
  it('normalizes initial legacy H1, H5 and H6 without changing paragraphs', () => {
    const nodes = [1, 5, 6].map((level) => ({
      type: 'heading', attrs: { level }, content: [{ type: 'text', text: 'Heading' }],
    }));
    const paragraph = { type: 'paragraph', content: [{ type: 'text', text: 'Text' }] };
    const opts = editorOptions({ type: 'doc', content: [...nodes, paragraph] });
    expect(opts.content.content.map((node) => node.attrs?.level)).toEqual([2, 4, 4, undefined]);
    expect(opts.content.content[0].attrs.legacyHeading).toBe(true);
    expect(opts.content.content[3]).toEqual(paragraph);
    const editor = new Editor({ extensions: headingExtensions(), content: opts.content });
    try {
      expect(editor.getHTML()).toContain('<h2 data-legacy-heading="true">');
      expect(editor.getJSON().content[0].attrs.legacyHeading).toBe(true);
    } finally { editor.destroy(); }
  });

  it('normalizes pasted headings, preserving attributes and nested formatting', () => {
    const transform = editorOptions().editorProps.transformPastedHTML;
    const template = document.createElement('template');
    template.innerHTML = transform('<h1 id="intro"><strong>A</strong></h1><h5>B</h5><h6>C</h6>');
    expect(template.content.querySelector('h2#intro strong').textContent).toBe('A');
    expect(template.content.querySelector('h2').dataset.legacyHeading).toBe('true');
    expect([...template.content.querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['B', 'C']);
    expect(template.content.querySelector('h1,h5,h6')).toBeNull();
  });

  it.each([
    '<p><strong>Normal text</strong></p>',
    '<tr><td>A</td><td>B</td></tr>',
    '<td>A</td><td>B</td>',
    '<tbody><tr><td>A</td></tr></tbody>',
  ])('leaves non-heading clipboard HTML unchanged: %s', (html) => {
    expect(editorOptions().editorProps.transformPastedHTML(html)).toBe(html);
  });

  it('preserves table structure even when pasted headings are normalized', () => {
    const transform = editorOptions().editorProps.transformPastedHTML;
    const template = document.createElement('template');
    template.innerHTML = transform('<tr><td><h1>A</h1></td><td>B</td></tr>');
    expect(template.content.querySelectorAll('tr > td')).toHaveLength(2);
    expect(template.content.querySelector('td > h2').textContent).toBe('A');
  });

  it('offers only paragraph, H2, H3 and H4 in the dropdown', () => {
    render(<HeadingSelect editor={{ isActive: () => false }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Text style' }));
    const options = screen.getAllByRole('option');
    expect(options.map((option) => option.dataset.level)).toEqual(['0', '2', '3', '4']);
    expect(options.map((option) => option.textContent)).toEqual(expect.arrayContaining([
      expect.stringContaining('Paragraph'), 'Heading', 'Subheading', 'Small heading',
    ]));
  });

  it.each([['#', 2], ['##', 2], ['###', 3], ['####', 4]])(
    'converts the Markdown shortcut %s to H%i', (prefix, level) => {
      const editor = new Editor({ extensions: headingExtensions(), content: `<p>${prefix}</p>` });
      try {
        const pos = prefix.length + 1;
        editor.commands.setTextSelection(pos);
        const handled = editor.view.someProp('handleTextInput', (handler) =>
          handler(editor.view, pos, pos, ' ', () => editor.state.tr.insertText(' ', pos, pos)));
        expect(handled).toBeTruthy();
        expect(editor.getJSON().content[0].type).toBe('heading');
        expect(editor.getJSON().content[0].attrs.level).toBe(level);
      } finally { editor.destroy(); }
    }
  );
});
