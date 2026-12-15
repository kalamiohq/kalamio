import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import TiptapRenderer from './tiptap-renderer';

describe('Article heading renderer', () => {
  it('renders legacy H1 as H2', () => {
    const content = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [{ type: 'text', text: 'Introduction' }],
        },
      ],
    };

    const { container } = render(
      <TiptapRenderer content={content} />
    );

    expect(container.querySelectorAll('h1')).toHaveLength(0);

    expect(
      screen.getByRole('heading', {
        level: 2,
        name: 'Introduction',
      })
    ).toBeInTheDocument();
  });

  it.each([2, 3, 4, 5, 6])(
    'preserves existing heading level %i',
    (level) => {
      const content = {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level },
            content: [{ type: 'text', text: 'Section' }],
          },
        ],
      };

      render(<TiptapRenderer content={content} />);

      expect(
        screen.getByRole('heading', {
          level,
          name: 'Section',
        })
      ).toBeInTheDocument();
    }
  );
});