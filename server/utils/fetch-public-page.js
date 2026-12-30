import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

/**
 * Fetch a page someone linked to, but only from the public internet.
 *
 * Link previews make the API request whatever URL a visitor sends. Without these checks that
 * request could reach addresses only the server can see: localhost, the cloud metadata service,
 * or other containers on the same network. So every hop has to be http(s) on the default port,
 * every DNS answer has to be a public address, and the socket connects to the address that was
 * checked, so a second DNS lookup can't swap in a private one.
 */

// IPv4 ranges that aren't the public internet (RFC 6890 and its updates).
const PRIVATE_V4 = new net.BlockList();
for (const [prefix, bits] of [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
    ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
    ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
    ['224.0.0.0', 4], ['240.0.0.0', 4],
]) PRIVATE_V4.addSubnet(prefix, bits, 'ipv4');

// IPv6: only global unicast (2000::/3) counts, minus the parts of it that aren't really public
// (protocol assignments such as Teredo, 6to4, and the documentation ranges).
const GLOBAL_V6 = new net.BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');
const SPECIAL_V6 = new net.BlockList();
for (const [prefix, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) {
    SPECIAL_V6.addSubnet(prefix, bits, 'ipv6');
}

/** True only for an IP address on the public internet. Anything unparseable counts as private. */
export const isPublicAddress = (address) => {
    try {
        switch (net.isIP(address)) {
            case 4: return !PRIVATE_V4.check(address, 'ipv4');
            case 6: return GLOBAL_V6.check(address, 'ipv6') && !SPECIAL_V6.check(address, 'ipv6');
            default: return false;
        }
    } catch {
        return false;
    }
};

const notAllowed = (message) => Object.assign(new Error(message), { code: 'LINK_NOT_ALLOWED' });

/**
 * Parse a link and reject anything that isn't plain http(s) on the default port: other schemes,
 * a username or password, an explicit port, or an IP address that isn't public. Hostnames are
 * checked when they're resolved (see lookupPublic).
 */
export const parsePublicUrl = (value) => {
    let url;
    try {
        url = new URL(value);
    } catch {
        throw notAllowed('Not a valid link');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw notAllowed('Only http and https links');
    if (url.username || url.password) throw notAllowed('Links with a username or password are not allowed');
    // URL drops the scheme's default port, so any port left here is a non-default one.
    if (url.port) throw notAllowed('Only the default port is allowed');
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
    if (!host) throw notAllowed('Not a valid link');
    if (net.isIP(host) && !isPublicAddress(host)) throw notAllowed('Address not allowed');
    return url;
};

/**
 * A `lookup` for http.request that only resolves to public addresses. If any answer is private
 * the whole lookup fails, and the request connects to the exact address that was checked.
 */
export const lookupPublic = (hostname, options, callback) => {
    const family = typeof options === 'object' ? options.family || 0 : options || 0;
    dns.lookup(hostname, { all: true, family })
        .then((answers) => {
            if (!answers.length || !answers.every(({ address }) => isPublicAddress(address))) {
                throw notAllowed('Address not allowed');
            }
            if (options?.all) callback(null, answers);
            else callback(null, answers[0].address, answers[0].family);
        })
        .catch((err) => callback(err));
};

const DECODERS = {
    gzip: zlib.createGunzip,
    'x-gzip': zlib.createGunzip,
    deflate: zlib.createInflate,
    br: zlib.createBrotliDecompress,
};

/** One GET, without following redirects. Reads at most `maxBytes` of the (decoded) body. */
const requestOnce = (url, { headers, deadline, maxBytes }) => new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    let timer;
    const finish = (fn, value) => { clearTimeout(timer); fn(value); };

    const req = client.get(url, { headers, lookup: lookupPublic, agent: false }, (res) => {
        const { statusCode: status, headers: responseHeaders } = res;
        if (status >= 300 && status < 400 && responseHeaders.location) {
            res.resume();
            finish(resolve, { status, location: responseHeaders.location });
            return;
        }

        const decode = DECODERS[(responseHeaders['content-encoding'] || '').trim().toLowerCase()];
        const body = decode ? res.pipe(decode()) : res;
        const chunks = [];
        let size = 0;
        const done = () => {
            res.destroy();
            if (body !== res) body.destroy();
            finish(resolve, { status, body: Buffer.concat(chunks).subarray(0, maxBytes).toString('utf8') });
        };
        body.on('data', (chunk) => {
            chunks.push(chunk);
            size += chunk.length;
            if (size >= maxBytes) done();
        });
        body.on('end', done);
        body.on('error', (err) => finish(reject, err));
        res.on('error', (err) => finish(reject, err));
    });

    timer = setTimeout(() => req.destroy(new Error('Timed out')), Math.max(1, deadline - Date.now()));
    req.on('error', (err) => finish(reject, err));
});

/**
 * Follow up to `maxRedirects` redirects, checking every hop with parsePublicUrl. `request` does a
 * single GET; it's a parameter so the redirect rules can be tested without a network.
 */
export const followPublicRedirects = async (link, request, {
    headers = {}, timeoutMs = 8000, maxBytes = 150_000, maxRedirects = 3,
} = {}) => {
    const deadline = Date.now() + timeoutMs;
    let url = parsePublicUrl(link);
    for (let redirects = 0; ; redirects++) {
        const res = await request(url, { headers, deadline, maxBytes });
        if (!res.location) return res;
        if (redirects >= maxRedirects) throw notAllowed('Too many redirects');
        url = parsePublicUrl(new URL(res.location, url).href);
    }
};

/** GET a public web page. Resolves to `{ status, body }`; rejects for links that aren't allowed. */
export const fetchPublicPage = (link, options) => followPublicRedirects(link, requestOnce, options);
