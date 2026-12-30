/**
 * URL Metadata Controller
 *
 * Server-side fetcher for OpenGraph / meta tags.
 * Special handling for platforms that block scraping (e.g. GitHub API).
 */
import { fetchPublicHtml } from '../services/safe-http-fetch.js';

// ── GitHub API (no auth needed for public data) ──────────────────────
async function fetchGitHubMeta(url) {
    const profileMatch = url.match(/github\.com\/([a-zA-Z0-9_.-]+)\/?$/);
    const repoMatch = url.match(/github\.com\/([a-zA-Z0-9_.-]+)\/([a-zA-Z0-9_.-]+)\/?$/);

    if (repoMatch) {
        const [, owner, repo] = repoMatch;
        const body = await fetchPublicHtml(`https://api.github.com/repos/${owner}/${repo}`, {
            headers: { 'Accept': 'application/vnd.github.v3+json' },
        });
        const data = JSON.parse(body);
        return {
            title: data.full_name,
            description: data.description || '',
            image: data.owner?.avatar_url || '',
            siteName: 'GitHub',
        };
    }

    if (profileMatch) {
        const [, username] = profileMatch;
        const body = await fetchPublicHtml(`https://api.github.com/users/${username}`, {
            headers: { 'Accept': 'application/vnd.github.v3+json' },
        });
        const data = JSON.parse(body);
        return {
            title: data.name || data.login,
            description: data.bio || `${data.public_repos} repositories · ${data.followers} followers`,
            image: data.avatar_url || '',
            siteName: 'GitHub',
        };
    }

    return null;
}

// ── Generic OG tag extraction ────────────────────────────────────────
const OG_RE = /<meta\s+(?:[^>]*?\s)?(?:property|name)\s*=\s*["']?(og:[^"'\s>]+|twitter:[^"'\s>]+|description)["']?\s+(?:[^>]*?\s)?content\s*=\s*["']([^"']*)["'][^>]*>/gi;
const OG_RE_ALT = /<meta\s+(?:[^>]*?\s)?content\s*=\s*["']([^"']*)["']\s+(?:[^>]*?\s)?(?:property|name)\s*=\s*["']?(og:[^"'\s>]+|twitter:[^"'\s>]+|description)["']?[^>]*>/gi;
const TITLE_RE = /<title[^>]*>([^<]*)<\/title>/i;

function extractMeta(html) {
    const meta = {};
    const titleMatch = html.match(TITLE_RE);
    if (titleMatch) meta._title = titleMatch[1].trim();

    let m;
    while ((m = OG_RE.exec(html)) !== null) meta[m[1].toLowerCase()] = m[2];
    while ((m = OG_RE_ALT.exec(html)) !== null) meta[m[2].toLowerCase()] = m[1];

    return {
        title: meta['og:title'] || meta['twitter:title'] || meta._title || '',
        description: meta['og:description'] || meta['twitter:description'] || meta['description'] || '',
        image: meta['og:image'] || meta['twitter:image'] || '',
        siteName: meta['og:site_name'] || '',
    };
}

async function fetchGenericMeta(url) {
    const html = await fetchPublicHtml(url);
    const meta = extractMeta(html);
    return (meta.title || meta.description || meta.image) ? meta : null;
}

export const fetchUrlMetadata = async (req, res) => {
    const { url } = req.body;
    if (!url || typeof url !== 'string') {
        return res.status(400).json({ error: 'url is required' });
    }

    try {
        let meta = null;

        // Try platform-specific APIs first
        if (url.includes('github.com')) {
            meta = await fetchGitHubMeta(url).catch(() => null);
        }

        // Fall back to generic OG scraping (won't work for LinkedIn, but works for many sites)
        if (!meta) {
            meta = await fetchGenericMeta(url).catch(() => null);
        }

        if (!meta) {
            return res.json({ title: '', description: '', image: '', siteName: '' });
        }

        res.set('Cache-Control', 'public, max-age=3600');
        return res.json(meta);
    } catch (err) {
        console.error('[metadata] Error for', url, ':', err.message);
        return res.json({ title: '', description: '', image: '', siteName: '' });
    }
};
