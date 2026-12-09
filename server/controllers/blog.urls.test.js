import { beforeEach, describe, expect, it, vi } from 'vitest'

// createBlog with the models mocked: Blog records what would be saved, so the tests can read the
// URLs that reach the database.
vi.mock('../Schema/Blog.js', () => {
  class Blog {
    constructor(data) {
      Object.assign(this, data)
      Blog.saved.push(data)
    }
    save() {
      return Promise.resolve({ _id: 'object-id', blog_id: this.blog_id })
    }
  }
  Blog.saved = []
  Blog.findOne = vi.fn()
  Blog.findOneAndUpdate = vi.fn()
  return { default: Blog }
})
vi.mock('../Schema/Post.js', () => ({ default: {} }))
vi.mock('../Schema/User.js', () => ({ default: { findOneAndUpdate: vi.fn() } }))
vi.mock('../Schema/Publication.js', () => ({ default: { findByIdAndUpdate: vi.fn() } }))
vi.mock('../Schema/Notification.js', () => ({ default: {} }))
vi.mock('../Schema/Like.js', () => ({ default: {} }))
vi.mock('../Schema/Comment.js', () => ({ default: {} }))
vi.mock('../Schema/Collection.js', () => ({ default: {} }))
vi.mock('../config/s3.js', () => ({ deleteMultipleFromS3: vi.fn() }))

import Blog from '../Schema/Blog.js'
import User from '../Schema/User.js'
import { createBlog } from './blog.controller.js'

const saveDraft = (content) =>
  new Promise((resolve) => {
    const res = {
      status: () => res,
      json: () => { resolve(Blog.saved.at(-1)); return res },
    }
    createBlog({ user: 'author-1', body: { title: 'A title', draft: true, content } }, res)
  })

const doc = (...content) => ({ type: 'doc', content })
const linkText = (href) => ({ type: 'text', text: 'read', marks: [{ type: 'link', attrs: { href } }] })
const paragraphWithLink = (href) => ({ type: 'paragraph', content: [linkText(href)] })

beforeEach(() => {
  Blog.saved.length = 0
  User.findOneAndUpdate.mockReset().mockResolvedValue({})
})

describe('createBlog checks the URLs in article content', () => {
  it('keeps web links and replaces other schemes, including ones with a tab inside', async () => {
    const saved = await saveDraft(doc(
      paragraphWithLink('https://example.com/a?b=1&c=2'),
      paragraphWithLink('java\tscript:alert(1)'),
      { type: 'embed', attrs: { provider: 'twitter', url: '\u0001javascript:alert(1)' } },
      { type: 'fileAttachment', attrs: { url: 'javascript:alert(1)', filename: 'notes.pdf' } },
    ))

    const [ok, bad, embed, file] = saved.content.content
    expect(ok.content[0].marks[0].attrs.href).toBe('https://example.com/a?b=1&c=2')
    expect(bad.content[0].marks[0].attrs.href).toBe('#')
    expect(embed.attrs.url).toBe('')
    expect(file.attrs.url).toBe('')
    expect(file.attrs.filename).toBe('notes.pdf')
  })

  it('checks a document sent wrapped in an array, the way content is stored', async () => {
    const saved = await saveDraft([doc(paragraphWithLink('java\nscript:alert(1)'))])

    expect(saved.content[0].content[0].content[0].marks[0].attrs.href).toBe('#')
  })

  it('checks links inside nested nodes', async () => {
    const saved = await saveDraft(doc({
      type: 'bulletList',
      content: [{ type: 'listItem', content: [paragraphWithLink('vbscript:msgbox(1)')] }],
    }))

    expect(saved.content.content[0].content[0].content[0].content[0].marks[0].attrs.href).toBe('#')
  })
})
