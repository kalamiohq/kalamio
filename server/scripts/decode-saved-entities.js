/**
 * Undo the HTML escaping that saving an article used to apply to plain text.
 *
 * createBlog ran the text of every TipTap node, and the article's title, description and tags,
 * through sanitize-html. Those values are plain text, so `cd a && b` was saved as `cd a &amp;&amp; b`
 * and readers saw the escaped form. New saves keep the text as typed. This decodes what was already
 * saved:
 *
 *     &amp;  ->  &      &lt;  ->  <      &gt;  ->  >      &quot;  ->  "      &#39;  ->  '
 *
 * Decoding happens once, in a single pass, so something typed as `&lt;` (saved as `&amp;lt;`)
 * comes back as `&lt;` and not as `<`.
 *
 * What it touches: the text nodes of TipTap articles, plus `title`, `des` and `tags`.
 * What it leaves alone: legacy EditorJS articles (their text is HTML, so `&amp;` is correct there),
 * and anything that isn't text. `updatedAt` is not changed, so articles don't look newly edited.
 *
 * What it cannot do: text the sanitizer deleted (a typed `<input>`, or everything after a typed
 * `<script>`) is gone and can't be recovered. Text that was never escaped but contains a literal
 * `&amp;` (for example an article about HTML entities) would also be decoded, so read the dry run
 * before applying.
 *
 * Dry run (default) — prints what WOULD change, writes nothing:
 *     node scripts/decode-saved-entities.js
 *
 * Apply:
 *     node scripts/decode-saved-entities.js --apply
 *
 * Requires DB_LOCATION in the environment (same var the server uses). Responses are cached, so
 * readers may keep seeing the old text until the cache expires or is flushed.
 */
import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import Blog from '../Schema/Blog.js';

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const ENTITY_RE = /&(?:amp|lt|gt|quot|#39);/g;

/** Decode the five entities the sanitizer wrote, once. Non-strings are returned as they are. */
export const decodeEntities = (value) =>
    (typeof value === 'string' ? value.replace(ENTITY_RE, (entity) => ENTITIES[entity]) : value);

/**
 * Decode the text nodes of a TipTap node list in place and record each change.
 * `changes` gets one `{ from, to }` per text node that changed.
 */
const decodeNodes = (nodes, changes) => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        if (node.type === 'text' && typeof node.text === 'string') {
            const decoded = decodeEntities(node.text);
            if (decoded !== node.text) {
                changes.push({ from: node.text, to: decoded });
                node.text = decoded;
            }
        }
        decodeNodes(node.content, changes);
    }
};

/**
 * Work out what to write for one stored article. The article is not modified.
 * Returns `{ set, changes }`: `set` is the $set document (empty when nothing changes) and
 * `changes` lists `{ field, from, to }` for the report.
 */
export const planArticleUpdate = (blog) => {
    const set = {};
    const changes = [];

    for (const field of ['title', 'des']) {
        const decoded = decodeEntities(blog[field]);
        if (decoded !== blog[field]) {
            set[field] = decoded;
            changes.push({ field, from: blog[field], to: decoded });
        }
    }

    if (Array.isArray(blog.tags)) {
        const tags = blog.tags.map(decodeEntities);
        tags.forEach((tag, i) => {
            if (tag !== blog.tags[i]) changes.push({ field: 'tags', from: blog.tags[i], to: tag });
        });
        if (tags.some((tag, i) => tag !== blog.tags[i])) set.tags = tags;
    }

    // Stored TipTap content is `[doc]` (an array of one document) or a bare `doc`; EditorJS content
    // has no `type: 'doc'`, so it is skipped.
    const content = structuredClone(blog.content ?? null);
    const docs = (Array.isArray(content) ? content : [content]).filter((doc) => doc?.type === 'doc');
    const textChanges = [];
    docs.forEach((doc) => decodeNodes(doc.content, textChanges));
    if (textChanges.length) {
        set.content = content;
        textChanges.forEach((c) => changes.push({ field: 'content', ...c }));
    }

    return { set, changes };
};

const snippet = (text, max = 70) => {
    const flat = String(text).replace(/\s+/g, ' ');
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

    const cursor = Blog.find({}, { blog_id: 1, title: 1, des: 1, tags: 1, content: 1 }).lean().cursor();

    const ops = [];
    const perField = { title: 0, des: 0, tags: 0, content: 0 };
    let scanned = 0;
    let articles = 0;

    for await (const blog of cursor) {
        scanned++;
        const { set, changes } = planArticleUpdate(blog);
        if (!changes.length) continue;

        articles++;
        changes.forEach((c) => { perField[c.field]++; });
        if (articles <= 25) {
            console.log(`${blog.blog_id}  (${changes.length} change${changes.length === 1 ? '' : 's'})`);
            changes.slice(0, 8).forEach((c) => {
                console.log(`    ${c.field.padEnd(7)} ${snippet(c.from)}\n    ${''.padEnd(7)} -> ${snippet(c.to)}`);
            });
            if (changes.length > 8) console.log(`    ... and ${changes.length - 8} more in this article`);
        }
        // timestamps: false keeps updatedAt as it was, so this doesn't look like an edit.
        ops.push({ updateOne: { filter: { _id: blog._id }, update: { $set: set }, timestamps: false } });
    }

    if (articles > 25) console.log(`\n... and ${articles - 25} more articles`);

    console.log(`\nScanned ${scanned} articles; ${articles} would change.`);
    console.log(`Changes by field: title ${perField.title}, description ${perField.des}, tags ${perField.tags}, text nodes ${perField.content}`);

    if (APPLY && ops.length) {
        const res = await Blog.bulkWrite(ops, { ordered: false });
        console.log(`\nApplied. Modified: ${res.modifiedCount}`);
        console.log('Cached responses may show the old text until the cache expires or is flushed.');
    } else if (!APPLY && ops.length) {
        console.log('\nDry run — nothing written. Re-run with --apply to write.');
    }

    await mongoose.connection.close();
};

// Only run when started from the command line, so the tests can import the functions above.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main().catch(async (err) => {
        console.error(err);
        await mongoose.connection.close().catch(() => {});
        process.exit(1);
    });
}
