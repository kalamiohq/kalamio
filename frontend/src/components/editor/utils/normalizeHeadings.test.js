import { describe, it, expect } from 'vitest';
import { normalizeHeadings } from './normalizeHeadings';

describe('normalizeHeadings', () => {
  it.each([
    [1, 2],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 4],
    [6, 4],
  ])('converts heading level %i to %i', (input, expected) => {
    const node = {
      type: 'heading',
      attrs: { level: input },
      content: [{ type: 'text', text: 'Sample heading' }],
    };

    const result = normalizeHeadings(node);

    expect(result.attrs.level).toBe(expected);
    expect(result.content).toEqual(node.content);
    expect(node.attrs.level).toBe(input);
  });

  it('preserves normal paragraphs', () => {
    const paragraph = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Normal text' }],
    };

    expect(normalizeHeadings(paragraph)).toEqual(paragraph);
  });

  it('normalizes headings inside a document', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 } },
        { type: 'heading', attrs: { level: 6 } },
      ],
    };

    const result = normalizeHeadings(doc);

    expect(result.content[0].attrs.level).toBe(2);
    expect(result.content[1].attrs.level).toBe(4);
  });

  it('handles null content', () => {
    expect(normalizeHeadings(null)).toBeNull();
  });
});