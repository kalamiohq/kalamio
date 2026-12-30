import { describe, expect, it, vi } from 'vitest';
import { createPinnedLookup, fetchPublicHtml, isPublicIp, resolvePublicAddress } from './safe-http-fetch.js';

const PUBLIC_V4 = { address: '93.184.216.34', family: 4 };

describe('public destination validation', () => {
    it.each([
        ['127.0.0.1', false],
        ['10.1.2.3', false],
        ['172.16.0.1', false],
        ['192.168.1.1', false],
        ['169.254.169.254', false],
        ['0.0.0.0', false],
        ['224.0.0.1', false],
        ['::1', false],
        ['fc00::1', false],
        ['fe80::1', false],
        ['2001:db8::1', false],
        ['::ffff:127.0.0.1', false],
        ['2606:4700:4700::1111', true],
    ])('classifies %s as public=%s', (address, expected) => {
        expect(isPublicIp(address)).toBe(expected);
    });

    it('accepts a public URL only when every DNS result is public', async () => {
        const resolver = vi.fn().mockResolvedValue([PUBLIC_V4]);
        await expect(resolvePublicAddress('example.com', resolver)).resolves.toEqual(PUBLIC_V4);
        await expect(resolvePublicAddress('example.com', vi.fn().mockResolvedValue([
            PUBLIC_V4,
            { address: '192.168.1.5', family: 4 },
        ]))).rejects.toThrow(/public IP/);
    });

    it('rejects DNS resolution failures', async () => {
        await expect(resolvePublicAddress('unresolvable.example', async () => { throw new Error('NXDOMAIN'); }))
            .rejects.toThrow('NXDOMAIN');
    });

    it.each([
        'http://localhost/',
        'http://service.localhost/',
        'http://127.0.0.1/',
        'http://10.1.2.3/',
        'http://[::1]/',
        'http://[fd00::1]/',
        'http://169.254.169.254/latest/meta-data/',
        'file:///etc/passwd',
        'ftp://example.com/file',
        'http://example.com:8080/',
    ])('rejects unsafe URL %s before making a request', async (url) => {
        const resolver = vi.fn().mockResolvedValue([PUBLIC_V4]);
        const requestImpl = vi.fn();
        await expect(fetchPublicHtml(url, { resolver, requestImpl })).rejects.toThrow();
        expect(requestImpl).not.toHaveBeenCalled();
    });
});

describe('fetchPublicHtml', () => {
    it('fetches a public page using the already validated address', async () => {
        const resolver = vi.fn().mockResolvedValue([PUBLIC_V4]);
        const requestImpl = vi.fn().mockResolvedValue({ statusCode: 200, body: '<title>Public</title>' });

        await expect(fetchPublicHtml('https://example.com/article', { resolver, requestImpl }))
            .resolves.toBe('<title>Public</title>');
        expect(requestImpl).toHaveBeenCalledWith(
            new URL('https://example.com/article'),
            PUBLIC_V4,
            expect.objectContaining({ maxBytes: 150_000 }),
        );
    });

    it('pins the request to the validated DNS answer (no second lookup for rebinding)', async () => {
        const resolver = vi.fn().mockResolvedValue([PUBLIC_V4]);
        const requestImpl = vi.fn().mockResolvedValue({ statusCode: 200, body: 'ok' });

        await fetchPublicHtml('http://rebind.example/', { resolver, requestImpl });

        expect(resolver).toHaveBeenCalledOnce();
        expect(requestImpl.mock.calls[0][1]).toEqual(PUBLIC_V4);
    });

    it('returns only the pinned address to Node even if DNS would later change', () => {
        const lookup = createPinnedLookup(PUBLIC_V4);
        const all = vi.fn();
        const single = vi.fn();

        lookup('rebind.example', { all: true }, all);
        lookup('rebind.example', { family: 0 }, single);

        expect(all).toHaveBeenCalledWith(null, [PUBLIC_V4]);
        expect(single).toHaveBeenCalledWith(null, PUBLIC_V4.address, PUBLIC_V4.family);
    });

    it.each([
        'http://localhost/private',
        'http://127.0.0.1/private',
        'http://10.0.0.1/private',
        'http://[fd00::1]/private',
    ])('revalidates redirect destinations: %s', async (location) => {
        const resolver = vi.fn().mockResolvedValue([PUBLIC_V4]);
        const requestImpl = vi.fn().mockResolvedValue({ statusCode: 302, location, body: '' });

        await expect(fetchPublicHtml('https://example.com/start', { resolver, requestImpl })).rejects.toThrow();
        expect(requestImpl).toHaveBeenCalledOnce();
    });

    it('rejects DNS names that resolve to private addresses', async () => {
        const resolver = vi.fn().mockResolvedValue([{ address: 'fd00::2', family: 6 }]);
        const requestImpl = vi.fn();
        await expect(fetchPublicHtml('https://internal.example/', { resolver, requestImpl })).rejects.toThrow(/public IP/);
        expect(requestImpl).not.toHaveBeenCalled();
    });

    it('rejects oversized responses', async () => {
        const requestImpl = vi.fn().mockResolvedValue({ statusCode: 200, body: 'x'.repeat(151_000) });
        await expect(fetchPublicHtml('https://example.com/', {
            resolver: vi.fn().mockResolvedValue([PUBLIC_V4]),
            requestImpl,
        })).rejects.toThrow(/too large/);
    });

    it('limits redirects', async () => {
        const requestImpl = vi.fn().mockResolvedValue({ statusCode: 302, location: '/again', body: '' });
        await expect(fetchPublicHtml('https://example.com/', {
            resolver: vi.fn().mockResolvedValue([PUBLIC_V4]),
            requestImpl,
            maxRedirects: 2,
        })).rejects.toThrow(/redirect/);
        expect(requestImpl).toHaveBeenCalledTimes(3);
    });
});
