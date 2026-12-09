import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

// These use the real Mongoose models. Compiling a model and building a document need no database
// connection, so nothing here touches MongoDB.
import Post from './Post.js'
import Blog from './Blog.js'
import TextPost from './TextPost.js'
import Publication from './Publication.js'

const serverDir = fileURLToPath(new URL('..', import.meta.url))

describe('Publication indexes', () => {
  it('declares the unique slug index once', () => {
    // A second declaration makes Mongoose 9 print a "Duplicate schema index" warning on every start.
    const slugIndexes = Publication.schema.indexes().filter(([fields]) => fields.slug !== undefined)

    expect(slugIndexes).toEqual([[{ slug: 1 }, expect.objectContaining({ unique: true })]])
  })
})

describe('Post discriminators', () => {
  it('stores articles and short posts in the blogs collection, keyed by type', () => {
    expect(Post.discriminators).toEqual({ blog: Blog, text_post: TextPost })
    expect(Blog.collection.collectionName).toBe('blogs')
    expect(TextPost.collection.collectionName).toBe('blogs')
    expect(new Blog({ title: 'An article' }).type).toBe('blog')
    expect(new TextPost({ text_content: 'A short post' }).type).toBe('text_post')
  })

  it('keeps publishedAt as the createdAt timestamp, which blog.controller.js writes around', () => {
    expect(Post.schema.options.timestamps).toEqual({ createdAt: 'publishedAt' })
    expect(Blog.schema.path('publishedAt').options.immutable).toBe(true)
  })
})

describe('query options', () => {
  // Mongoose 9.2 deprecated `new` and `returnOriginal` on findOneAndUpdate/findOneAndReplace in
  // favour of `returnDocument: 'after' | 'before'`, and logs a warning each time they are used.
  it('uses returnDocument instead of the deprecated new and returnOriginal options', () => {
    const sourceFiles = (dir) => readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      if (name === 'node_modules') return []
      if (statSync(path).isDirectory()) return sourceFiles(path)
      return name.endsWith('.js') && !name.endsWith('.test.js') ? [path] : []
    })

    const offenders = sourceFiles(serverDir).flatMap((path) => readFileSync(path, 'utf8')
      .split('\n')
      .map((line, i) => ({ line, at: `${relative(serverDir, path)}:${i + 1}` }))
      .filter(({ line }) => /\b(new|returnOriginal)\s*:\s*(true|false)\b/.test(line))
      .map(({ at }) => at))

    expect(offenders).toEqual([])
  })
})
