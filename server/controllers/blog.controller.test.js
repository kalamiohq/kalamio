import { beforeEach, describe, expect, it, vi } from 'vitest'

// createBlog with the database mocked. Blog is a small class so the tests can read exactly what
// would have been saved; the other models are only imported by the controller.
vi.mock('../Schema/Blog.js', () => {
  class Blog {
    constructor(data) {
      Object.assign(this, data)
      Blog.created.push(data)
    }
    save() {
      return Promise.resolve({ _id: 'blog-object-id', blog_id: this.blog_id })
    }
  }
  Blog.created = []
  Blog.findOne = vi.fn()
  Blog.findOneAndUpdate = vi.fn()
  Blog.collection = { updateOne: vi.fn() }
  return { default: Blog }
})
vi.mock('../Schema/Post.js', () => ({ default: { find: vi.fn(), deleteMany: vi.fn() } }))
vi.mock('../Schema/User.js', () => ({ default: { findOneAndUpdate: vi.fn() } }))
vi.mock('../Schema/Publication.js', () => ({ default: { findByIdAndUpdate: vi.fn() } }))
vi.mock('../Schema/Notification.js', () => ({ default: { deleteMany: vi.fn() } }))
vi.mock('../Schema/Like.js', () => ({ default: { deleteMany: vi.fn() } }))
vi.mock('../Schema/Comment.js', () => ({ default: { deleteMany: vi.fn() } }))
vi.mock('../Schema/Collection.js', () => ({ default: { updateMany: vi.fn() } }))
vi.mock('../config/s3.js', () => ({ deleteMultipleFromS3: vi.fn() }))

import Blog from '../Schema/Blog.js'
import Post from '../Schema/Post.js'
import User from '../Schema/User.js'
import Publication from '../Schema/Publication.js'
import Notification from '../Schema/Notification.js'
import Like from '../Schema/Like.js'
import Comment from '../Schema/Comment.js'
import Collection from '../Schema/Collection.js'
import { createBlog, bulkDeleteBlogs } from './blog.controller.js'

// Runs createBlog and resolves with the status and body it answered with.
const save = (body) =>
  new Promise((resolve) => {
    let status = 200
    const res = {
      status: (code) => { status = code; return res },
      json: (payload) => { resolve({ status, body: payload }); return res },
    }
    createBlog({ user: 'author-1', body }, res)
  })

const text = (value, marks) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) })
const doc = (...content) => ({ type: 'doc', content })

// A draft needs only a title, so most tests use it and read back what was saved.
const saveDraft = async (content, extra = {}) => {
  const res = await save({ title: 'A title', draft: true, content, ...extra })
  expect(res.status).toBe(200)
  return Blog.created.at(-1)
}

beforeEach(() => {
  Blog.created.length = 0
  Blog.findOne.mockReset()
  Blog.findOneAndUpdate.mockReset()
  Blog.collection.updateOne.mockReset().mockResolvedValue({})
  Post.find.mockReset()
  Post.deleteMany.mockReset().mockResolvedValue({})
  User.findOneAndUpdate.mockReset().mockResolvedValue({})
  Publication.findByIdAndUpdate.mockReset().mockResolvedValue({})
  Notification.deleteMany.mockReset().mockResolvedValue({})
  Like.deleteMany.mockReset().mockResolvedValue({})
  Comment.deleteMany.mockReset().mockResolvedValue({})
  Collection.updateMany.mockReset().mockResolvedValue({})
})

describe('createBlog keeps TipTap text exactly as typed', () => {
  it('keeps && and a shell command in a code block', async () => {
    const saved = await saveDraft(doc({ type: 'codeBlock', content: [text('cd server && npm install')] }))

    expect(saved.content.content[0].content[0].text).toBe('cd server && npm install')
  })

  it('keeps & in a heading and in a list item', async () => {
    const saved = await saveDraft(
      doc(
        { type: 'heading', attrs: { level: 2 }, content: [text('AI & Infrastructure')] },
        { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [text('R&D')] }] }] },
      ),
    )

    expect(saved.content.content[0].content[0].text).toBe('AI & Infrastructure')
    expect(saved.content.content[1].content[0].content[0].content[0].text).toBe('R&D')
  })

  it('keeps < and > in code', async () => {
    const saved = await saveDraft(doc({ type: 'codeBlock', content: [text('if (a < b && c > d) {}')] }))

    expect(saved.content.content[0].content[0].text).toBe('if (a < b && c > d) {}')
  })

  it('keeps text that looks like an HTML tag instead of deleting it', async () => {
    const saved = await saveDraft(
      doc(
        { type: 'paragraph', content: [text('Add <input type="file"> to the form')] },
        { type: 'paragraph', content: [text('Use <script> carefully')] },
        { type: 'codeBlock', content: [text('<div class="x"><script>alert(1)</script></div>')] },
      ),
    )

    expect(saved.content.content[0].content[0].text).toBe('Add <input type="file"> to the form')
    expect(saved.content.content[1].content[0].text).toBe('Use <script> carefully')
    expect(saved.content.content[2].content[0].text).toBe('<div class="x"><script>alert(1)</script></div>')
  })

  it('keeps text that already contains an entity, so saving twice never changes it', async () => {
    const saved = await saveDraft(doc({ type: 'paragraph', content: [text('Write &amp; for an ampersand')] }))

    expect(saved.content.content[0].content[0].text).toBe('Write &amp; for an ampersand')
  })

  it('keeps text inside marked and nested nodes', async () => {
    const saved = await saveDraft(
      doc({
        type: 'blockquote',
        content: [{ type: 'paragraph', content: [text('Tom & Jerry', [{ type: 'bold' }])] }],
      }),
    )

    expect(saved.content.content[0].content[0].content[0].text).toBe('Tom & Jerry')
  })
})

describe('createBlog still checks URLs in TipTap content', () => {
  const linkHref = (saved) => saved.content.content[0].content[0].marks[0].attrs.href
  const withLink = (href) =>
    doc({ type: 'paragraph', content: [text('click', [{ type: 'link', attrs: { href } }])] })

  it.each([
    ['a javascript: link', 'javascript:alert(1)'],
    ['a javascript: link in capitals with leading spaces', '  JavaScript:alert(1)'],
    ['a data: link', 'data:text/html,<script>alert(1)</script>'],
  ])('replaces %s with #', async (_name, href) => {
    const saved = await saveDraft(withLink(href))

    expect(linkHref(saved)).toBe('#')
  })

  it('leaves a normal link alone', async () => {
    const saved = await saveDraft(withLink('https://example.com/a?b=1&c=2'))

    expect(linkHref(saved)).toBe('https://example.com/a?b=1&c=2')
  })

  it('empties an embed whose url is javascript:', async () => {
    const saved = await saveDraft(doc({ type: 'embed', attrs: { url: 'javascript:alert(1)' } }))

    expect(saved.content.content[0].attrs.url).toBe('')
  })

  it('leaves a normal embed url alone', async () => {
    const saved = await saveDraft(doc({ type: 'embed', attrs: { url: 'https://youtu.be/abc' } }))

    expect(saved.content.content[0].attrs.url).toBe('https://youtu.be/abc')
  })
})

describe('createBlog still sanitizes legacy EditorJS content', () => {
  // EditorJS text is inserted into the page as HTML, so it has to stay cleaned.
  const blocks = (...data) => ({ blocks: data.map((d) => ({ type: 'paragraph', data: d })) })

  it('removes scripts and event handlers from block text', async () => {
    const saved = await saveDraft(
      blocks({ text: 'Hello <b>world</b><script>alert(1)</script><img src="x" onerror="alert(1)">' }),
    )

    const cleaned = saved.content.blocks[0].data.text
    expect(cleaned).toContain('<b>world</b>')
    expect(cleaned).not.toContain('<script')
    expect(cleaned).not.toContain('onerror')
  })

  it('cleans list items', async () => {
    const saved = await saveDraft(blocks({ items: ['one <b>two</b>', 'three<script>alert(1)</script>'] }))

    expect(saved.content.blocks[0].data.items[0]).toBe('one <b>two</b>')
    expect(saved.content.blocks[0].data.items[1]).not.toContain('<script')
  })

  it('still escapes a bare & in block text, which is correct for HTML', async () => {
    const saved = await saveDraft(blocks({ text: 'AI & Infrastructure' }))

    expect(saved.content.blocks[0].data.text).toBe('AI &amp; Infrastructure')
  })
})

describe('createBlog keeps the title, description and tags as typed', () => {
  it('stores a title and description with & and < unchanged', async () => {
    const saved = await saveDraft(doc(), { title: 'Tom & Jerry <3', des: 'AI & Infrastructure, a < b' })

    expect(saved.title).toBe('Tom & Jerry <3')
    expect(saved.des).toBe('AI & Infrastructure, a < b')
  })

  it('keeps tags as typed apart from lower-casing them', async () => {
    const saved = await saveDraft(doc(), { tags: ['AI & ML', 'C#', 'R&D'] })

    expect(saved.tags).toEqual(['ai & ml', 'c#', 'r&d'])
  })

  it('builds the article url from letters and digits only', async () => {
    await saveDraft(doc(), { title: 'Tom & Jerry <3' })

    expect(Blog.created.at(-1).blog_id).toMatch(/^Tom-Jerry-3/)
  })

  it('still rejects a missing title', async () => {
    const res = await save({ draft: true, content: doc() })

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('You must provide a title')
  })

  it('still publishes an article with a description, banner and tags', async () => {
    const res = await save({
      title: 'Tom & Jerry',
      des: 'A short description & more',
      banner: 'https://example.com/banner.png',
      tags: ['cartoons'],
      content: doc({ type: 'paragraph', content: [text('Hello & welcome')] }),
    })

    expect(res.status).toBe(200)
    expect(Blog.created.at(-1).des).toBe('A short description & more')
  })

  it('still rejects a description over 200 characters on publish', async () => {
    const res = await save({
      title: 'T',
      des: 'x'.repeat(201),
      banner: 'b',
      tags: ['t'],
      content: doc({ type: 'paragraph', content: [text('Hi')] }),
    })

    expect(res.status).toBe(403)
  })
})

describe('createBlog keeps text as typed when an existing article is edited', () => {
  it('updates with the title, tags and text unchanged', async () => {
    Blog.findOne.mockResolvedValue({ draft: true, publication: null })
    Blog.findOneAndUpdate.mockResolvedValue({ _id: 'blog-object-id' })

    const res = await save({
      id: 'my-article-abc',
      title: 'Tom & Jerry',
      draft: true,
      tags: ['AI & ML'],
      content: doc({ type: 'codeBlock', content: [text('cd a && b')] }),
    })

    expect(res.status).toBe(200)
    const update = Blog.findOneAndUpdate.mock.calls[0][1]
    expect(update.title).toBe('Tom & Jerry')
    expect(update.tags).toEqual(['ai & ml'])
    expect(update.content.content[0].content[0].text).toBe('cd a && b')
  })
})

describe('createBlog updates user total_posts when publishing a draft', () => {
  const publishBody = (extra = {}) => ({
    id: 'draft-abc',
    title: 'Ready to publish',
    des: 'Summary',
    banner: 'https://example.com/banner.png',
    tags: ['news'],
    draft: false,
    content: doc({ type: 'paragraph', content: [text('Body')] }),
    ...extra,
  })

  it('increments account_info.total_posts when a saved draft is published', async () => {
    Blog.findOne.mockResolvedValue({ draft: true, publication: null })
    Blog.findOneAndUpdate.mockResolvedValue({ _id: 'blog-object-id' })

    const res = await save(publishBody())

    expect(res.status).toBe(200)
    expect(Blog.collection.updateOne).toHaveBeenCalledTimes(1)
    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'author-1' },
      { $inc: { 'account_info.total_posts': 1 } },
    )
  })

  it('does not increment account_info.total_posts when saving an edit to a draft', async () => {
    Blog.findOne.mockResolvedValue({ draft: true, publication: null })
    Blog.findOneAndUpdate.mockResolvedValue({ _id: 'blog-object-id' })

    const res = await save(publishBody({ draft: true }))

    expect(res.status).toBe(200)
    expect(User.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('does not increment account_info.total_posts when editing an already-published article', async () => {
    Blog.findOne.mockResolvedValue({ draft: false, publication: null })
    Blog.findOneAndUpdate.mockResolvedValue({ _id: 'blog-object-id' })

    const res = await save(publishBody())

    expect(res.status).toBe(200)
    expect(User.findOneAndUpdate).not.toHaveBeenCalled()
  })
})

describe('bulkDeleteBlogs user total_posts count', () => {
  const runBulkDelete = async (blog_ids) => {
    let status = 200
    let body
    const res = {
      status: (code) => { status = code; return res },
      json: (payload) => { body = payload; return res },
    }
    await bulkDeleteBlogs({ user: 'author-1', body: { blog_ids } }, res)
    return { status, body }
  }

  it('decrements total_posts only for published articles and still pulls all deleted refs', async () => {
    const posts = [
      { _id: 'p1', draft: false, type: 'blog', publication: 'pub-1' },
      { _id: 'p2', draft: false, type: 'blog', publication: null },
      { _id: 'p3', draft: true, type: 'blog', publication: 'pub-1' },
      { _id: 'p4', draft: false, type: 'text_post', publication: 'pub-1' },
    ]
    Post.find.mockReturnValue({ select: vi.fn().mockResolvedValue(posts) })

    const res = await runBulkDelete(['b1', 'b2', 'b3', 'b4'])

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ deleted_count: 4 })
    expect(Publication.findByIdAndUpdate).toHaveBeenCalledWith('pub-1', { $inc: { total_posts: -1 } })
    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'author-1' },
      {
        $pull: { blogs: { $in: ['p1', 'p2', 'p3', 'p4'] } },
        $inc: { 'account_info.total_posts': -2 },
      },
    )
  })

  it('omits $inc when deleting only drafts and short posts', async () => {
    const posts = [
      { _id: 'p3', draft: true, type: 'blog', publication: null },
      { _id: 'p4', draft: false, type: 'text_post', publication: null },
    ]
    Post.find.mockReturnValue({ select: vi.fn().mockResolvedValue(posts) })

    const res = await runBulkDelete(['b3', 'b4'])

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ deleted_count: 2 })
    expect(User.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'author-1' },
      { $pull: { blogs: { $in: ['p3', 'p4'] } } },
    )
  })
})
