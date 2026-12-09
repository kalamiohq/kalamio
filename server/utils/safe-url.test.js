import { describe, it, expect } from 'vitest';
import { isSafeUrl, cleanNodeUrls } from './safe-url.js';

describe('isSafeUrl', () => {
    it.each([
        'https://example.com/post',
        'http://example.com',
        'HTTPS://EXAMPLE.COM',
        '/user/ada',
        '#notes',
        'example.com/page',
        '//example.com/path',
    ])('accepts the web link %s', (url) => {
        expect(isSafeUrl(url)).toBe(true);
    });

    it.each([
        'javascript:alert(1)',
        'JavaScript:alert(1)',
        ' javascript:alert(1)',
        'java\tscript:alert(1)',
        'java\nscript:alert(1)',
        'javascript\r:alert(1)',
        '\u0001javascript:alert(1)',
        '\u0000javascript:alert(1)',
        'data:text/html,<p>hi</p>',
        'vbscript:msgbox(1)',
        'file:///etc/passwd',
        'ftp://example.com',
    ])('rejects %j', (url) => {
        expect(isSafeUrl(url)).toBe(false);
        expect(isSafeUrl(url, { allowContact: true })).toBe(false);
    });

    it('allows mailto: and tel: only for contact links', () => {
        expect(isSafeUrl('mailto:ada@example.com')).toBe(false);
        expect(isSafeUrl('mailto:ada@example.com', { allowContact: true })).toBe(true);
        expect(isSafeUrl('tel:+15551234567', { allowContact: true })).toBe(true);
    });

    it('rejects values that are not strings or not URLs', () => {
        expect(isSafeUrl(undefined)).toBe(false);
        expect(isSafeUrl(null)).toBe(false);
        expect(isSafeUrl(42)).toBe(false);
        expect(isSafeUrl({ href: 'https://example.com' })).toBe(false);
        expect(isSafeUrl('http://[::1')).toBe(false);
    });
});

describe('cleanNodeUrls', () => {
    const textWithLink = (href) => ({
        type: 'text',
        text: 'read more',
        marks: [{ type: 'bold' }, { type: 'link', attrs: { href, target: '_blank' } }],
    });

    it('keeps web, mailto: and tel: links', () => {
        for (const href of ['https://example.com', '/blog/abc', 'mailto:ada@example.com', 'tel:+1555']) {
            const node = textWithLink(href);
            expect(cleanNodeUrls(node)).toEqual([]);
            expect(node.marks[1].attrs.href).toBe(href);
        }
    });

    it('replaces a link with another scheme with #, and reports it', () => {
        const node = textWithLink('java\tscript:alert(1)');
        expect(cleanNodeUrls(node)).toEqual([{ attr: 'link.href', from: 'java\tscript:alert(1)' }]);
        expect(node.marks[1].attrs.href).toBe('#');
        expect(node.marks[0]).toEqual({ type: 'bold' });
    });

    it.each([
        ['embed', 'url'],
        ['youtube', 'src'],
        ['fileAttachment', 'url'],
    ])('empties a %s %s that is not a web link', (type, attr) => {
        const node = { type, attrs: { [attr]: '\u0001javascript:alert(1)' } };
        expect(cleanNodeUrls(node)).toEqual([{ attr: `${type}.${attr}`, from: '\u0001javascript:alert(1)' }]);
        expect(node.attrs[attr]).toBe('');
    });

    it.each([
        ['embed', 'url', 'https://x.com/ada/status/1'],
        ['youtube', 'src', 'https://www.youtube.com/watch?v=abc'],
        ['fileAttachment', 'url', 'https://cdn.example.com/files/report.pdf'],
    ])('keeps a %s %s that is a web link', (type, attr, value) => {
        const node = { type, attrs: { [attr]: value } };
        expect(cleanNodeUrls(node)).toEqual([]);
        expect(node.attrs[attr]).toBe(value);
    });

    it('ignores nodes without URLs and odd input', () => {
        expect(cleanNodeUrls({ type: 'paragraph' })).toEqual([]);
        expect(cleanNodeUrls({ type: 'embed' })).toEqual([]);
        expect(cleanNodeUrls({ type: 'embed', attrs: { url: '' } })).toEqual([]);
        expect(cleanNodeUrls(null)).toEqual([]);
        expect(cleanNodeUrls('text')).toEqual([]);
    });
});
