// Which URLs an article, a profile or a publication may link to.
//
// Checked with the URL parser instead of a prefix test, because browsers ignore tabs and
// newlines anywhere in a URL and control characters before it. The parser reads the scheme
// the same way the browser will.
//
// Relative URLs ("/user/ada", "#notes", "example.com") are resolved against a placeholder
// https origin, so they count as web links.

const WEB_PROTOCOLS = new Set(['http:', 'https:']);
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const BASE = 'https://example.invalid/';

/**
 * True when `value` is a web link (http, https or relative). With `allowContact`, mailto: and
 * tel: links are allowed too.
 */
export const isSafeUrl = (value, { allowContact = false } = {}) => {
    if (typeof value !== 'string') return false;
    let url;
    try {
        url = new URL(value, BASE);
    } catch {
        return false;
    }
    return (allowContact ? LINK_PROTOCOLS : WEB_PROTOCOLS).has(url.protocol);
};

// TipTap nodes whose attribute holds a URL a reader can open or that loads in the page.
const NODE_URL_ATTRS = {
    embed: 'url',
    youtube: 'src',
    fileAttachment: 'url',
};

/**
 * Clear the URLs in one TipTap node that aren't allowed: a link mark's href becomes '#', and an
 * embed, YouTube or file attachment URL becomes ''. Changes the node in place and returns what
 * it changed, as `{ attr, from }` entries.
 */
export const cleanNodeUrls = (node) => {
    const changes = [];
    if (!node || typeof node !== 'object') return changes;

    if (Array.isArray(node.marks)) {
        for (const mark of node.marks) {
            const href = mark?.attrs?.href;
            if (mark?.type === 'link' && href != null && href !== '#' && !isSafeUrl(href, { allowContact: true })) {
                changes.push({ attr: 'link.href', from: href });
                mark.attrs.href = '#';
            }
        }
    }

    const attr = NODE_URL_ATTRS[node.type];
    const value = attr && node.attrs ? node.attrs[attr] : undefined;
    if (value != null && value !== '' && !isSafeUrl(value)) {
        changes.push({ attr: `${node.type}.${attr}`, from: value });
        node.attrs[attr] = '';
    }

    return changes;
};
