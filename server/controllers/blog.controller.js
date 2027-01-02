import Blog from '../Schema/Blog.js';
import Post from '../Schema/Post.js';
import User from '../Schema/User.js';
import Publication from '../Schema/Publication.js';
import Notification from '../Schema/Notification.js';
import Like from '../Schema/Like.js';
import Comment from '../Schema/Comment.js';
import Collection from '../Schema/Collection.js';
import { nanoid } from 'nanoid';
import sanitizeHtml from 'sanitize-html';
import { estimateReadTime } from '../utils/read-time.js';
import { cleanNodeUrls } from '../utils/safe-url.js';

const sanitizeOptions = {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'b', 'i', 'u', 'strong', 'em', 'ol', 'ul', 'li', 'code', 'pre', 'br', 'span', 'div', 'mark', 'table', 'tr', 'td', 'th', 'tbody', 'thead']),
    allowedAttributes: {
        '*': ['style', 'class'],
        'a': ['href', 'name', 'target'],
        'img': ['src', 'alt', 'title', 'width', 'height']
    }
};

// Make Tiptap JSON nodes safe to store, recursively.
//
// Text nodes are plain text, not HTML, so they are stored exactly as typed. Running them through
// sanitizeHtml turned `&` into `&amp;` and deleted anything that looked like a tag (`<input>`),
// and readers saw the result. They can stay as typed because the article page renders them with
// React (which escapes them) and code blocks through lowlight's toHtml (which escapes them too);
// no text node is ever inserted as HTML. Only link and embed URLs need checking here.
// The legacy EditorJS path below is different: its text IS inserted as HTML, so it is still sanitized.
const sanitizeTiptapNodes = (nodes) => {
    if (!Array.isArray(nodes)) return nodes;
    return nodes.map(node => {
        if (node.content) {
            node.content = sanitizeTiptapNodes(node.content);
        }
        // Links may be http(s), relative, mailto: or tel:; embed, YouTube and file URLs only
        // http(s) or relative. See utils/safe-url.js.
        cleanNodeUrls(node);
        return node;
    });
};

// Create or update a blog post
export const createBlog = (req, res) => {

    let authorId = req.user;

    let { title, banner, scroll_image, content, des, tags, draft, id, publication } = req.body;

    // `publication` must be an ObjectId string, or null/'' to detach (undefined = unchanged).
    // Reject anything else BEFORE any write: a NUMBER passes bson's lenient ObjectId constructor,
    // so a garbage id used to commit onto the post and the counter half-applied (-1 on the old
    // publication) before the Publication update threw — corrupted doc + drifted count + no cache
    // flush (non-2xx).
    if (publication != null && publication !== '' &&
        !(typeof publication === 'string' && /^[0-9a-fA-F]{24}$/.test(publication))) {
        return res.status(400).json({ error: "Invalid publication id" });
    }

    // Title, description and tags are plain text too, so they are stored as typed ("Tom & Jerry",
    // not "Tom &amp; Jerry"). Everywhere they are shown is escaped: React on the site, escapeHtml in
    // the prerender page, the RSS feed and the sitemap, and the JSON-LD escapes `<`.
    const asText = (value) => (value == null ? '' : String(value));
    title = asText(title);
    des = asText(des);
    tags = tags ? tags.map(asText) : [];

    // Sanitize content (supports both Tiptap and EditorJS formats). The schema stores content as an
    // array and the reader accepts a document bare or wrapped in one, so check every item either way.
    if (content) {
        const items = Array.isArray(content) ? content : [content];
        for (const item of items) {
            if (item && item.type === 'doc' && Array.isArray(item.content)) {
                // Tiptap JSON format
                item.content = sanitizeTiptapNodes(item.content);
            } else if (item && Array.isArray(item.blocks)) {
                // Legacy EditorJS format
                item.blocks = item.blocks.map(block => {
                    if (block.data && block.data.text) {
                        block.data.text = sanitizeHtml(block.data.text, sanitizeOptions);
                    }
                    if (block.data && block.data.items) {
                        block.data.items = block.data.items.map(item => sanitizeHtml(item, sanitizeOptions));
                    }
                    return block;
                });
            }
        }
    }

    // ── Validation ────────────────────────────────
    if(!title.length){
        return res.status(403).json({ error: "You must provide a title" });
    }

    if(!draft){
        if(!des.length || des.length > 200){
            return res.status(403).json({ error: "You must provide blog description under 200 characters" });
        }
        if(!banner.length){
            return res.status(403).json({ error: "You must provide blog banner to publish it" });
        }
        const hasContent = content?.type === 'doc'
            ? (content.content && content.content.length > 0)
            : (content?.blocks && content.blocks.length > 0);
        if(!hasContent){
            return res.status(403).json({ error: "There must be some blog content to publish it" });
        }
        if(!tags.length || tags.length > 10){
            return res.status(403).json({ error: "Provide tags to publish the blog, maximum 10" });
        }
    }

    tags = tags.map(tag => tag.toLowerCase());

    // Generate blog_id
    let blog_id = id || (title.replace(/[^a-zA-Z0-9]/g, ' ').replace(/\s+/g, "-").trim() + nanoid());

    if(id){

        Blog.findOne({ blog_id, author: authorId })
        .then(async existingBlog => {
            if (!existingBlog) return res.status(403).json({ error: "You don't have permission to edit this blog" });

            if (!existingBlog.draft && draft) {
                return res.status(403).json({ error: "Published posts can't be moved back to drafts" });
            }

            const shouldBeDraft = existingBlog.draft ? Boolean(draft) : false;
            const isPublishing = existingBlog.draft && !shouldBeDraft;

            let updateData = {
                title, des, banner, content, tags,
                draft: shouldBeDraft,
                readTime: estimateReadTime(content, title, des),
                edited: true
            };

            // Only overwrite scroll_image when the client actually sent it (undefined = leave as-is),
            // so editing a post without touching the scroll cover doesn't wipe it.
            if (scroll_image !== undefined) {
                updateData.scroll_image = scroll_image || '';
            }

            // Handle publication change on update
            if (publication !== undefined) {
                updateData.publication = publication || null;
            }

            const blog = await Blog.findOneAndUpdate({ blog_id, author: authorId }, updateData);
            if (!blog) return res.status(403).json({ error: "You don't have permission to edit this blog" });

            // Stamp the publish time. publishedAt is aliased to Mongoose's createdAt
            // (Post.js: `timestamps: { createdAt: 'publishedAt' }`), which Mongoose marks IMMUTABLE —
            // so a normal ODM write silently drops any change to it, and the draft's creation time
            // leaked through as the published date. Mongoose 7 ignored both `timestamps:false` and
            // `overwriteImmutable` here; Mongoose 9 honours `overwriteImmutable: true`, so this could
            // become a normal update. A targeted raw write (just two Date fields, no casting) still
            // reliably sets it, and only runs after ownership is confirmed above. Direct (non-draft)
            // publishes are unaffected — their createdAt already IS now.
            if (isPublishing) {
                await Blog.collection.updateOne(
                    { _id: blog._id },
                    { $set: { publishedAt: new Date(), updatedAt: new Date() } },
                );
                await User.findOneAndUpdate(
                    { _id: authorId },
                    { $inc: { "account_info.total_posts": 1 } },
                );
            }

            // Publication counters. A post counts toward a publication's total_posts only while it
            // is PUBLISHED in it (the create path increments only when `publication && !draft`), so
            // compare the post's COUNTED state before vs after the edit — not the raw ids:
            //   • `publication === undefined` means the client omitted the field (unchanged) — the
            //     raw derivation treated it as a REMOVAL and decremented a publication the post was
            //     still in;
            //   • publishing a draft INTO a publication has equal old/new ids, so an id-only compare
            //     silently skipped the +1 and the publication stayed undercounted forever;
            //   • a draft-only edit was never counted to begin with, so changing its publication
            //     must not touch counters (it used to -1 an increment that never happened).
            const oldPubId = existingBlog.publication?.toString() || null;
            const newPubId = publication === undefined
                ? oldPubId // field not sent → publication unchanged
                : ((publication || null)?.toString?.() || publication || null);

            const oldCounted = !existingBlog.draft ? oldPubId : null;
            const newCounted = !shouldBeDraft ? newPubId : null;

            if (oldCounted !== newCounted) {
                if (oldCounted) {
                    await Publication.findByIdAndUpdate(oldCounted, { $inc: { total_posts: -1 } });
                }
                if (newCounted) {
                    await Publication.findByIdAndUpdate(newCounted, { $inc: { total_posts: 1 } });
                }
            }

            return res.status(200).json({ id: blog_id });
        })
        .catch(err => {
            return res.status(500).json({ error: err.message });
        })

    } else{
        
        let blog = new Blog({
            title, des, banner, scroll_image: scroll_image || '', content, tags, author: authorId, blog_id,
            draft: Boolean(draft),
            readTime: estimateReadTime(content, title, des),
            publication: publication || undefined,
        })

        blog.save().then(async blog => {

        let incrementVal = draft ? 0 : 1;

        // If blog is linked to a publication, increment its post count
        if (publication && !draft) {
            await Publication.findByIdAndUpdate(publication, { $inc: { total_posts: 1 } }).catch(() => {});
        }

        User.findOneAndUpdate({ _id: authorId }, { $inc : { "account_info.total_posts" : incrementVal }, $push : { "blogs": blog._id } })
        .then(user => {
            return res.status(200).json({ id: blog.blog_id })
        })
        .catch(err => {
            return res.status(500).json({ error: "Failed to update total posts number" })
        })

        })
        .catch(err => {
            return res.status(500).json({ error: err.message })
        })

    }

};

// Bulk delete blogs (with ownership check and cascading cleanup)
export const bulkDeleteBlogs = async (req, res) => {

    let user_id = req.user;
    let { blog_ids } = req.body;

    if (!blog_ids || !Array.isArray(blog_ids) || blog_ids.length === 0) {
        return res.status(400).json({ error: "blog_ids must be a non-empty array" });
    }

    // Find only posts owned by this user (publication/draft/type needed for counter release below)
    const posts = await Post.find({ blog_id: { $in: blog_ids }, author: user_id }).select('_id publication draft type');
    const post_ids = posts.map(p => p._id);

    if (post_ids.length === 0) {
        return res.status(200).json({ deleted_count: 0 });
    }

    // Release publication total_posts slots and count user total_posts decrements for counted
    // posts only (published articles — recalc.js's rule). Deletes without this left counters
    // out of sync, with the route's cache flush re-caching stale publication counts.
    const pubDecrements = new Map();
    let publishedArticleCount = 0;
    for (const p of posts) {
        if (!p.draft && p.type !== 'text_post') {
            publishedArticleCount += 1;
            if (p.publication) {
                const key = p.publication.toString();
                pubDecrements.set(key, (pubDecrements.get(key) || 0) + 1);
            }
        }
    }

    // Cascade delete all related data in parallel
    await Promise.all([
        Comment.deleteMany({ blog_id: { $in: post_ids } }),
        Notification.deleteMany({ blog: { $in: post_ids } }),
        // Likes are separate records from notifications now — cascade them too.
        Like.deleteMany({ blog: { $in: post_ids } }),
        Collection.updateMany(
            { 'articles.blog': { $in: post_ids } },
            [
                { $set: { articles: { $filter: {
                    input: '$articles',
                    cond: { $not: [{ $in: ['$$this.blog', post_ids] }] }
                } } } },
                { $set: { total_articles: { $size: '$articles' } } }
            ],
            { updatePipeline: true }
        ),
        Post.deleteMany({ _id: { $in: post_ids } }),
        ...Array.from(pubDecrements, ([pubId, n]) =>
            Publication.findByIdAndUpdate(pubId, { $inc: { total_posts: -n } })
        ),
    ]);

    // Update user: remove blog refs and decrement total_posts for published articles only
    const userUpdate = { $pull: { blogs: { $in: post_ids } } };
    if (publishedArticleCount > 0) {
        userUpdate.$inc = { "account_info.total_posts": -publishedArticleCount };
    }
    await User.findOneAndUpdate({ _id: user_id }, userUpdate);

    return res.status(200).json({ deleted_count: post_ids.length });

};
