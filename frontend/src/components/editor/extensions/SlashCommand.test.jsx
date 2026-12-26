import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import getExtensions from './index';

describe('slash menu', () => {
  let editor, actions;

  const insert = text => act(async () => {
    editor.commands.insertContent(text);
  });

  const press = key => act(async () => {
    fireEvent.keyDown(editor.view.dom, { key });
  });

  beforeEach(() => {
    actions = {
      openImage: vi.fn(),
      openEmbed: vi.fn(),
    };

    editor = new Editor({
      extensions: getExtensions({
        mentionSuggestion: {},
        slashCommand: actions,
      }),
    });
  });

  afterEach(async () => {
    await act(async () => {
      editor?.destroy();
    });
  });

  it.each([
    ['Heading', 'heading', 1],
    ['Subheading', 'heading', 2],
    ['Bulleted list', 'bulletList'],
    ['Numbered list', 'orderedList'],
    ['Quote', 'blockquote'],
    ['Code block', 'codeBlock'],
    ['Divider', 'horizontalRule'],
    ['Table', 'table'],
  ])('replaces the query with %s', async (label, type, level) => {
    await insert('/' + label.toLowerCase());

    const option = await screen.findByRole('option', {
      name: label,
    });

    await act(async () => {
      fireEvent.click(option);
    });

    const block = editor.state.doc.firstChild;

    expect(block.type.name).toBe(type);

    if (level) {
      expect(block.attrs.level).toBe(level);
    }

    if (type === 'table') {
      expect(block.childCount).toBe(3);
      expect(block.firstChild.childCount).toBe(3);

      expect(
        block.firstChild.firstChild.type.name
      ).toBe('tableHeader');
    }

    expect(editor.state.doc.textContent).toBe('');
  });

  it.each(['Image', 'Embed'])(
    'opens the existing %s flow',
    async label => {
      await insert('/' + label);

      await screen.findByRole('option', {
        name: label,
      });

      await press('Enter');

      expect(
        actions['open' + label]
      ).toHaveBeenCalledOnce();

      expect(editor.getText()).toBe('');
    }
  );

    it('filters and navigates using arrow keys', async () => {
    await insert('/');

    expect(
      await screen.findAllByRole('option')
    ).toHaveLength(10);

    await insert('LiSt');

    await screen.findByRole('option', {
      name: 'Bulleted list',
      selected: true,
    });

    await press('ArrowUp');

    await screen.findByRole('option', {
      name: 'Numbered list',
      selected: true,
    });

    await press('ArrowDown');
    await press('Enter');

    expect(
      editor.state.doc.firstChild.type.name
    ).toBe('bulletList');
  });

  it('dismisses with Escape and keeps typed text', async () => {
    await insert('/div');

    await screen.findByRole('option', {
      name: 'Divider',
    });

    await press('Escape');

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(editor.getText()).toBe('/div');
  });

  it('ignores inline slashes, existing suffixes and code blocks', () => {
    editor.commands.insertContent('and/or');

    expect(
      document.querySelector('.slash-popup')
    ).toBeNull();

    editor.commands.setTextSelection(1);
    editor.commands.insertContent('/');

    expect(
      document.querySelector('.slash-popup')
    ).toBeNull();

    editor.commands.clearContent();
    editor.commands.setCodeBlock();
    editor.commands.insertContent('/');

    expect(
      document.querySelector('.slash-popup')
    ).toBeNull();
  });
    it.each([
    ['Bulleted list', 'bulletList', 'toggleBulletList'],
    ['Numbered list', 'orderedList', 'toggleOrderedList'],
    ['Quote', 'blockquote', 'toggleBlockquote'],
  ])(
    'preserves an existing %s when selected again',
    async (label, type, command) => {
      editor.commands[command]();

      expect(editor.isActive(type)).toBe(true);

      await insert('/' + label.toLowerCase());

      await screen.findByRole('option', {
        name: label,
      });

      await press('Enter');

      expect(editor.isActive(type)).toBe(true);
      expect(editor.state.doc.firstChild.type.name).toBe(type);
      expect(editor.state.doc.textContent).toBe('');
      expect(screen.queryByRole('listbox')).toBeNull();
    }
  );

  it.each([
    ['ol', 'ul', 'Numbered list', 'orderedList', 'orderedList'],
    ['ul', 'ol', 'Bulleted list', 'bulletList', 'bulletList'],
    ['ol', 'ul', 'Bulleted list', 'orderedList', 'bulletList'],
    ['ul', 'ol', 'Numbered list', 'bulletList', 'orderedList'],
  ])(
    'handles <%s> containing <%s> when selecting %s',
    async (outer, inner, label, expectedOuter, expectedInner) => {
      await act(async () => {
        editor.commands.setContent(
          `<${outer}><li><p>Parent</p><${inner}><li><p></p></li></${inner}></li></${outer}>`
        );

        editor.commands.focus('end');
      });

      await insert('/' + label.toLowerCase());

      await screen.findByRole('option', {
        name: label,
      });

      await press('Enter');

      const outerList = editor.state.doc.firstChild;
      const innerList = outerList.firstChild.lastChild;

      expect(outerList.type.name).toBe(expectedOuter);
      expect(innerList.type.name).toBe(expectedInner);
      expect(editor.state.doc.textContent).toBe('Parent');
      expect(screen.queryByRole('listbox')).toBeNull();
    }
  );

  it('connects the editor to the active slash menu option', async () => {
    await insert('/');

    const listbox = await screen.findByRole('listbox');

    const heading = await screen.findByRole('option', {
      name: 'Heading',
    });

    expect(listbox.id).toBeTruthy();
    expect(heading.id).toBeTruthy();

    expect(editor.view.dom).toHaveAttribute(
      'aria-controls',
      listbox.id
    );

    expect(editor.view.dom).toHaveAttribute(
      'aria-activedescendant',
      heading.id
    );

    await press('ArrowDown');

    const subheading = await screen.findByRole('option', {
      name: 'Subheading',
      selected: true,
    });

    expect(editor.view.dom).toHaveAttribute(
      'aria-activedescendant',
      subheading.id
    );

    await press('ArrowUp');

    expect(editor.view.dom).toHaveAttribute(
      'aria-activedescendant',
      heading.id
    );
  });

  it('preserves option IDs when filtering the slash menu', async () => {
    await insert('/');

    const table = await screen.findByRole('option', {
      name: 'Table',
    });

    const tableId = table.id;

    expect(tableId).toBeTruthy();

    await insert('tab');

    const filteredTable = await screen.findByRole('option', {
      name: 'Table',
      selected: true,
    });

    expect(filteredTable.id).toBe(tableId);

    expect(editor.view.dom).toHaveAttribute(
      'aria-activedescendant',
      tableId
    );

    await insert('xyz');

    await waitFor(() => {
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    expect(editor.view.dom).not.toHaveAttribute('aria-controls');

    expect(editor.view.dom).not.toHaveAttribute(
      'aria-activedescendant'
    );
  });

  it('clears accessibility attributes when the menu closes', async () => {
    await insert('/');

    await screen.findByRole('listbox');

    expect(editor.view.dom).toHaveAttribute('aria-controls');

    expect(editor.view.dom).toHaveAttribute(
      'aria-activedescendant'
    );

    await press('Escape');

    expect(editor.view.dom).not.toHaveAttribute('aria-controls');

    expect(editor.view.dom).not.toHaveAttribute(
      'aria-activedescendant'
    );

    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
