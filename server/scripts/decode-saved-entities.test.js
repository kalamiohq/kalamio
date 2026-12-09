import { describe, expect, it, vi } from 'vitest'

// Only the decoding logic is under test: nothing here connects to a database.
vi.mock('dotenv/config', () => ({}))
vi.mock('mongoose', () => ({ default: { connect: vi.fn(), connection: { close: vi.fn() } } }))
vi.mock('../Schema/Blog.js', () => ({ default: {} }))

import { decodeEntities, planArticleUpdate } from './decode-saved-entities.js'

const text = (value) => ({ type: 'text', text: value })
const para = (value) => ({ type: 'paragraph', content: [text(value)] })

describe('decodeEntities', () => {
  it.each([
    ['&amp;', '&'],
    ['&lt;', '<'],
    ['&gt;', '>'],
    ['&quot;', '"'],
    ['&#39;', "'"],
  ])('decodes %s', (entity, expected) => {
    expect(decodeEntities(`a ${entity} b`)).toBe(`a ${expected} b`)
  })

  it('decodes the text the sanitizer produced for the examples in the issue', () => {
    expect(decodeEntities('cd server &amp;&amp; npm install')).toBe('cd server && npm install')
    expect(decodeEntities('AI &amp; Infrastructure')).toBe('AI & Infrastructure')
    expect(decodeEntities('if (a &lt; b)')).toBe('if (a < b)')
  })

  it('decodes once, so text typed as an entity is restored and not decoded twice', () => {
    expect(decodeEntities('&amp;lt;')).toBe('&lt;')
    expect(decodeEntities('&amp;amp;')).toBe('&amp;')
  })

  it('leaves other entities and bare ampersands alone', () => {
    expect(decodeEntities('&nbsp; &copy; &#x27; a & b &amp')).toBe('&nbsp; &copy; &#x27; a & b &amp')
  })

  it('returns non-strings as they are', () => {
    expect(decodeEntities(undefined)).toBeUndefined()
    expect(decodeEntities(null)).toBeNull()
    expect(decodeEntities(7)).toBe(7)
  })
})

describe('planArticleUpdate', () => {
  it('decodes text nodes in a code block, a heading and a list item', () => {
    const content = [
      {
        type: 'doc',
        content: [
          { type: 'codeBlock', content: [text('cd server &amp;&amp; npm install')] },
          { type: 'heading', attrs: { level: 2 }, content: [text('AI &amp; Infrastructure')] },
          { type: 'bulletList', content: [{ type: 'listItem', content: [para('R&amp;D')] }] },
        ],
      },
    ]

    const { set, changes } = planArticleUpdate({ blog_id: 'a', content })

    const [doc] = set.content
    expect(doc.content[0].content[0].text).toBe('cd server && npm install')
    expect(doc.content[1].content[0].text).toBe('AI & Infrastructure')
    expect(doc.content[2].content[0].content[0].content[0].text).toBe('R&D')
    expect(changes).toHaveLength(3)
    expect(changes.every((c) => c.field === 'content')).toBe(true)
  })

  it('handles content stored as a bare document and not an array', () => {
    const content = { type: 'doc', content: [para('a &lt; b')] }

    const { set } = planArticleUpdate({ content })

    expect(set.content.content[0].content[0].text).toBe('a < b')
  })

  it('does not change the article it was given', () => {
    const content = [{ type: 'doc', content: [para('a &amp; b')] }]
    const blog = { title: 'T &amp; J', tags: ['r&amp;d'], content }
    const before = structuredClone(blog)

    planArticleUpdate(blog)

    expect(blog).toEqual(before)
  })

  it('decodes the title, description and tags', () => {
    const { set, changes } = planArticleUpdate({
      title: 'Tom &amp; Jerry',
      des: 'Cats &amp; mice, a &lt; b',
      tags: ['ai &amp; ml', 'plain'],
    })

    expect(set).toEqual({
      title: 'Tom & Jerry',
      des: 'Cats & mice, a < b',
      tags: ['ai & ml', 'plain'],
    })
    expect(changes.map((c) => c.field)).toEqual(['title', 'des', 'tags'])
  })

  it('leaves legacy EditorJS articles alone, because their text is HTML', () => {
    const content = [{ blocks: [{ type: 'paragraph', data: { text: 'AI &amp; <b>Infrastructure</b>' } }] }]

    const { set, changes } = planArticleUpdate({ content })

    expect(set).toEqual({})
    expect(changes).toEqual([])
  })

  it('only changes text, not link addresses or other attributes', () => {
    const content = [
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'a &amp; b',
                marks: [{ type: 'link', attrs: { href: 'https://example.com/?x=1&amp;y=2' } }],
              },
              { type: 'image', attrs: { src: 'https://example.com/i.png?a=1&amp;b=2', alt: 'a &amp; b' } },
            ],
          },
        ],
      },
    ]

    const { set } = planArticleUpdate({ content })

    const [paragraph] = set.content[0].content
    expect(paragraph.content[0].text).toBe('a & b')
    expect(paragraph.content[0].marks[0].attrs.href).toBe('https://example.com/?x=1&amp;y=2')
    expect(paragraph.content[1].attrs).toEqual({ src: 'https://example.com/i.png?a=1&amp;b=2', alt: 'a &amp; b' })
  })

  it('returns nothing to write when no text needs decoding', () => {
    const { set, changes } = planArticleUpdate({
      title: 'Plain title',
      des: 'Plain description',
      tags: ['one', 'two'],
      content: [{ type: 'doc', content: [para('Nothing to decode & nothing to change')] }],
    })

    expect(set).toEqual({})
    expect(changes).toEqual([])
  })

  it('copes with missing fields', () => {
    expect(planArticleUpdate({})).toEqual({ set: {}, changes: [] })
    expect(planArticleUpdate({ content: null, tags: null })).toEqual({ set: {}, changes: [] })
    expect(planArticleUpdate({ content: [{ type: 'doc' }] })).toEqual({ set: {}, changes: [] })
  })
})
