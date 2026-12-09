// Which stored URLs the app will turn into links.
//
// Articles, embeds, profiles and publications hold URLs that other people typed, and older ones
// were saved before the server checked them. Checked with the URL parser instead of a prefix test,
// because browsers ignore tabs and newlines anywhere in a URL and control characters before it.
// The server applies the same rule when saving (server/utils/safe-url.js).

const WEB_PROTOCOLS = ["http:", "https:"];
const LINK_PROTOCOLS = ["http:", "https:", "mailto:", "tel:"];
const BASE = "https://example.invalid/";

/**
 * Returns `value` when it's a web link (http, https or relative), or, with `allowContact`, a
 * mailto: or tel: link. Returns undefined otherwise, so `<a href={safeHref(url)}>` renders no link.
 */
export const safeHref = (value, { allowContact = false } = {}) => {
    if (typeof value !== "string" || !value.trim()) return undefined;
    let url;
    try {
        url = new URL(value, BASE);
    } catch {
        return undefined;
    }
    return (allowContact ? LINK_PROTOCOLS : WEB_PROTOCOLS).includes(url.protocol) ? value : undefined;
};
