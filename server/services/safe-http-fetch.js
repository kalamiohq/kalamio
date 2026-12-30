import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_BYTES = 150_000;
const MAX_REDIRECTS = 4;

const IPV4_DENY_RANGES = [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
    ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
    ['192.31.196.0', 24], ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
    ['192.175.48.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
    ['224.0.0.0', 4], ['240.0.0.0', 4],
];

const ipv4Number = (address) => address.split('.').reduce((value, octet) => ((value << 8) | Number(octet)) >>> 0, 0);

const ipv4InRange = (address, network, prefix) => {
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (ipv4Number(address) & mask) === (ipv4Number(network) & mask);
};

const ipv6Groups = (address) => {
    let normalized = address.toLowerCase();
    if (normalized.includes('%')) return null;

    if (normalized.includes('.')) {
        const lastColon = normalized.lastIndexOf(':');
        const ipv4 = normalized.slice(lastColon + 1);
        if (isIP(ipv4) !== 4) return null;
        const octets = ipv4.split('.').map(Number);
        normalized = `${normalized.slice(0, lastColon)}:${((octets[0] << 8) | octets[1]).toString(16)}:${((octets[2] << 8) | octets[3]).toString(16)}`;
    }

    const halves = normalized.split('::');
    if (halves.length > 2) return null;
    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    if (left.some(group => !/^[0-9a-f]{1,4}$/.test(group)) || right.some(group => !/^[0-9a-f]{1,4}$/.test(group))) return null;

    const missing = 8 - left.length - right.length;
    if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
    return [...left, ...Array(missing).fill('0'), ...right].map(group => Number.parseInt(group, 16));
};

export const isPublicIp = (address) => {
    const family = isIP(address);
    if (family === 4) return !IPV4_DENY_RANGES.some(([network, prefix]) => ipv4InRange(address, network, prefix));
    if (family !== 6) return false;

    const groups = ipv6Groups(address);
    if (!groups) return false;
    const [first, second, third] = groups;

    // Only global unicast space (2000::/3) can be a public preview destination.
    if (first < 0x2000 || first > 0x3fff) return false;
    // IETF special-purpose, benchmarking, documentation, and 6to4 transition ranges.
    if (first === 0x2001 && second <= 0x01ff) return false;
    if (first === 0x2001 && second === 0x0002) return false;
    if (first === 0x2001 && second === 0x0db8) return false;
    if (first === 0x2002) return false;
    if (first === 0x3fff && second <= 0x000f) return false;
    // IPv4-mapped IPv6 is not in global unicast, but keep the explicit guard for clarity.
    if (groups.slice(0, 5).every(group => group === 0) && groups[5] === 0xffff) return false;
    return true;
};

const normalizeHostname = (hostname) => hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

const validateUrl = (input) => {
    let url;
    try {
        url = new URL(input);
    } catch {
        throw new Error('Invalid URL');
    }

    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Unsupported URL protocol');
    if (url.username || url.password) throw new Error('Credentials in URLs are not supported');

    const hostname = normalizeHostname(url.hostname);
    if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
        throw new Error('Local destinations are not supported');
    }

    const expectedPort = url.protocol === 'https:' ? '443' : '80';
    const port = url.port || expectedPort;
    if (port !== expectedPort) throw new Error('Unsupported URL port');
    return { url, hostname };
};

export const resolvePublicAddress = async (hostname, resolver = dns.lookup) => {
    const family = isIP(hostname);
    const records = family
        ? [{ address: hostname, family }]
        : await resolver(hostname, { all: true, verbatim: true });

    if (!Array.isArray(records) || records.length === 0 || records.some(record => !isPublicIp(record.address))) {
        throw new Error('Destination does not resolve exclusively to public IP addresses');
    }
    return records[0];
};

export const createPinnedLookup = (address) => (hostname, options, callback) => {
    if (options?.all) callback(null, [address]);
    else callback(null, address.address, address.family);
};

const requestPinned = (url, address, { timeoutMs, maxBytes, headers }) => new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    let settled = false;
    let request;
    const finish = (error, result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(result);
    };

    const timer = setTimeout(() => request?.destroy(new Error('Upstream request timed out')), timeoutMs);
    timer.unref?.();

    try {
        request = transport.request(url, {
            method: 'GET',
            maxHeaderSize: 16 * 1024,
            headers: {
                'User-Agent': 'Kalamio/1.0 link preview',
                'Accept': 'text/html,application/xhtml+xml',
                'Accept-Encoding': 'identity',
                ...headers,
            },
            // Pin the connection to the address that passed the public-IP check. TLS still uses
            // the URL hostname for SNI and certificate validation.
            lookup: createPinnedLookup(address),
        }, (response) => {
            const statusCode = response.statusCode || 0;
            const location = response.headers.location;
            if ([301, 302, 303, 307, 308].includes(statusCode)) {
                response.destroy();
                finish(null, { statusCode, location, body: '' });
                return;
            }

            const declaredLength = Number(response.headers['content-length']);
            if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
                response.destroy();
                request.destroy();
                finish(new Error('Upstream response is too large'));
                return;
            }

            const chunks = [];
            let bytes = 0;
            response.on('data', (chunk) => {
                bytes += chunk.length;
                if (bytes > maxBytes) {
                    response.destroy();
                    request.destroy();
                    finish(new Error('Upstream response is too large'));
                    return;
                }
                chunks.push(chunk);
            });
            response.on('end', () => finish(null, { statusCode, body: Buffer.concat(chunks).toString('utf8') }));
            response.on('error', error => finish(error));
        });
        request.on('error', error => finish(error));
        request.end();
    } catch (error) {
        finish(error);
    }
});

const withTimeout = async (promise, timeoutMs) => {
    let timer;
    try {
        return await Promise.race([
            promise,
            new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error('DNS lookup timed out')), timeoutMs);
                timer.unref?.();
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
};

/** Fetch a small public HTML page while pinning every request to its validated DNS result. */
export const fetchPublicHtml = async (input, {
    resolver = dns.lookup,
    requestImpl = requestPinned,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    maxRedirects = MAX_REDIRECTS,
    headers,
} = {}) => {
    let current = input;
    const deadline = Date.now() + timeoutMs;

    for (let redirects = 0; redirects <= maxRedirects; redirects++) {
        const { url, hostname } = validateUrl(current);
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) throw new Error('Upstream request timed out');
        const address = await withTimeout(resolvePublicAddress(hostname, resolver), remainingMs);
        const requestTimeoutMs = deadline - Date.now();
        if (requestTimeoutMs <= 0) throw new Error('Upstream request timed out');
        const result = await requestImpl(url, address, { timeoutMs: requestTimeoutMs, maxBytes, headers });

        if ([301, 302, 303, 307, 308].includes(result.statusCode)) {
            if (!result.location || redirects === maxRedirects) throw new Error('Too many redirects');
            current = new URL(result.location, url).toString();
            continue;
        }
        if (result.statusCode < 200 || result.statusCode >= 300) throw new Error('Upstream request failed');
        if (Buffer.byteLength(result.body) > maxBytes) throw new Error('Upstream response is too large');
        return result.body;
    }

    throw new Error('Too many redirects');
};
