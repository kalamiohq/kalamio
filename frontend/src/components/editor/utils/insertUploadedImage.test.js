import { Editor } from '@tiptap/core';
import { expect, it } from 'vitest';
import getExtensions from '../extensions';
import { insertUploadedImage } from './insertUploadedImage';

it.each([
  ['forward selection', 2, 4, null, 'abc', 'd'],
  ['backward selection', 4, 2, null, 'a', 'bcd'],
  ['explicit drop position', 2, 4, 3, 'ab', 'cd'],
])('preserves text with a %s', (_, from, to, pos, left, right) => {
  const editor = new Editor({
    extensions: getExtensions({ mentionSuggestion: {} }),
    content: '<p>abcd</p>',
  });

  try {
    editor.commands.setTextSelection({ from, to });

    const image = {
      src: '/test.png',
      width: 100,
      height: 80,
    };

    expect(insertUploadedImage(editor, image, pos)).toBe(true);

    const doc = editor.state.doc;

    expect(doc.textContent).toBe('abcd');
    expect(doc.childCount).toBe(3);
    expect(doc.child(0).textContent).toBe(left);
    expect(doc.child(1).type.name).toBe('image');
    expect(doc.child(1).attrs.src).toBe(image.src);
    expect(doc.child(2).textContent).toBe(right);
  } finally {
    editor.destroy();
  }
});