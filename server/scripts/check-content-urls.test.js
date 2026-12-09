import { describe, it, expect, vi } from 'vitest';

vi.mock('../Schema/Blog.js', () => ({ default: {} }));

import { planArticle } from './check-content-urls.js';

const doc = (...content) => ({ type: 'doc', content });
const link = (href) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] }],
});

describe('planArticle', () => {
    it('finds nothing in an article with only web links', () => {
        const { changes } = planArticle({ content: [doc(link('https://example.com'), link('/blog/abc'))] });
        expect(changes).toEqual([]);
    });

    it('cleans links and embeds in a stored [doc], without changing the input', () => {
        const blog = {
            content: [doc(
                link('java\tscript:alert(1)'),
                { type: 'embed', attrs: { provider: 'twitter', url: 'javascript:alert(1)' } },
            )],
        };
        const before = structuredClone(blog);

        const { content, changes } = planArticle(blog);

        expect(changes.map((c) => c.attr)).toEqual(['link.href', 'embed.url']);
        expect(content[0].content[0].content[0].marks[0].attrs.href).toBe('#');
        expect(content[0].content[1].attrs.url).toBe('');
        expect(blog).toEqual(before);
    });

    it('handles a bare doc, nested nodes and legacy content', () => {
        const nested = { content: doc({ type: 'blockquote', content: [link('vbscript:x')] }) };
        expect(planArticle(nested).changes).toHaveLength(1);

        expect(planArticle({ content: [{ blocks: [{ type: 'paragraph', data: { text: '<a href="javascript:x">x</a>' } }] }] }).changes).toEqual([]);
        expect(planArticle({ content: null }).changes).toEqual([]);
        expect(planArticle({}).changes).toEqual([]);
    });
});
