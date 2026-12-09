/**
 * List saved articles whose links or embeds use a URL scheme the app no longer accepts.
 *
 * Saving an article now keeps only http(s) and relative URLs (plus mailto: and tel: for links),
 * checked with the URL parser (utils/safe-url.js). Articles saved before that may still hold other
 * URLs. The reader already refuses to link them, so this is for finding and cleaning them up.
 *
 * Dry run (default) — prints what WOULD change, writes nothing:
 *     node scripts/check-content-urls.js
 *
 * Apply — makes the same change a save would: a link becomes '#', an embed, YouTube or file URL
 * becomes '':
 *     node scripts/check-content-urls.js --apply
 *
 * Requires DB_LOCATION in the environment (same var the server uses). `updatedAt` is not changed.
 * Responses are cached, so readers may see the old content until the cache expires or is flushed.
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import Blog from '../Schema/Blog.js';
import { cleanNodeUrls } from '../utils/safe-url.js';

const walk = (nodes, changes) => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        changes.push(...cleanNodeUrls(node));
        walk(node.content, changes);
    }
};

/**
 * Work out the cleaned content for one stored article without changing the article.
 * Returns `{ content, changes }`; `changes` is empty when nothing needs cleaning.
 */
export const planArticle = (blog) => {
    const content = structuredClone(blog.content ?? null);
    const items = Array.isArray(content) ? content : [content];
    const changes = [];
    for (const item of items) {
        if (item?.type === 'doc') walk(item.content, changes);
    }
    return { content, changes };
};

const snippet = (value, max = 80) => {
    const flat = JSON.stringify(String(value));
    return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

const main = async () => {
    const APPLY = process.argv.includes('--apply');

    if (!process.env.DB_LOCATION) {
        console.error('DB_LOCATION is not set — refusing to run.');
        process.exit(1);
    }

    await mongoose.connect(process.env.DB_LOCATION);
    console.log(`Connected. Mode: ${APPLY ? 'APPLY (will write)' : 'DRY RUN (no writes)'}\n`);

    const cursor = Blog.find({}, { blog_id: 1, author: 1, draft: 1, content: 1 }).lean().cursor();

    const ops = [];
    let scanned = 0;

    for await (const blog of cursor) {
        scanned++;
        const { content, changes } = planArticle(blog);
        if (!changes.length) continue;

        console.log(`${blog.blog_id}  author ${blog.author}${blog.draft ? '  (draft)' : ''}`);
        changes.forEach((c) => console.log(`    ${c.attr.padEnd(18)} ${snippet(c.from)}`));
        ops.push({ updateOne: { filter: { _id: blog._id }, update: { $set: { content } }, timestamps: false } });
    }

    console.log(`\nScanned ${scanned} articles; ${ops.length} have URLs to clean.`);

    if (APPLY && ops.length) {
        const res = await Blog.bulkWrite(ops, { ordered: false });
        console.log(`Applied. Modified: ${res.modifiedCount}`);
    } else if (!APPLY && ops.length) {
        console.log('Dry run — nothing written. Re-run with --apply to write.');
    }

    await mongoose.connection.close();
};

// Only run when started from the command line, so tests can import planArticle.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(async (err) => {
        console.error(err);
        await mongoose.connection.close().catch(() => {});
        process.exit(1);
    });
}
