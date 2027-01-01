import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'

// The /add-comment pipeline (auth → Zod → controller) for replies that carry images and a poll,
// with the database mocked.

// config/s3.js reads these on import. With them, both kinds of upload URL are our own: absolute
// ones under S3_ENDPOINT (local development) and relative ones (a Codespace, S3_PUBLIC_ENDPOINT "/").
vi.hoisted(() => {
  Object.assign(process.env, {
    S3_ENDPOINT: 'http://localhost:9000',
    S3_PUBLIC_ENDPOINT: '/',
    AWS_BUCKET: 'kalamio-dev',
    CDN_DOMAIN: '',
  })
})

const db = vi.hoisted(() => ({
  commentSaved: vi.fn(),
  Comment: { exists: vi.fn(), findOneAndUpdate: vi.fn() },
  Post: { findById: vi.fn(), findOneAndUpdate: vi.fn() },
  User: { findById: vi.fn() },
  Notification: { findOneAndUpdate: vi.fn() },
}))

vi.mock('../Schema/Comment.js', () => {
  class Comment {
    constructor(doc) { this.doc = doc }
    save() {
      db.commentSaved(this.doc)
      return Promise.resolve({ ...this.doc, _id: 'comment-new', commentedAt: '2026-12-13T00:00:00.000Z', children: [] })
    }
  }
  return { default: Object.assign(Comment, db.Comment) }
})
vi.mock('../Schema/Notification.js', () => {
  class Notification {
    save() { return Promise.resolve() }
  }
  return { default: Object.assign(Notification, db.Notification) }
})
vi.mock('../Schema/Post.js', () => ({ default: db.Post }))
vi.mock('../Schema/User.js', () => ({ default: db.User }))
vi.mock('../Schema/Like.js', () => ({ default: {} }))
vi.mock('../utils/notify.js', () => ({ emitNotification: vi.fn(), emitBlogUpdate: vi.fn() }))
// The feed-cache flush has its own tests (middleware/cache.test.js). Here it would call Upstash.
vi.mock('../middleware/cache.js', () => ({ invalidateCacheOnWrite: () => (req, res, next) => next() }))

import commentRoutes from './comment.routes.js'

const app = express().use(express.json()).use('/api/v1', commentRoutes)

describe('POST /add-comment with images and a poll', () => {
  let token

  const send = (body) =>
    request(app).post('/api/v1/add-comment').set('Authorization', `Bearer ${token}`).send(body)

  // What the short-post composer sends when someone replies to a post, plus `extra`.
  const reply = (extra) => ({ _id: 'post-1', blog_author: 'author-1', comment: 'Which one?', ...extra })

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    token = jwt.sign({ id: 'reader-1' }, process.env.JWT_ACCESS_SECRET)
  })

  beforeEach(() => {
    vi.clearAllMocks()
    db.User.findById.mockReturnValue({ select: () => ({ lean: () => Promise.resolve({}) }) })
    // The post and the parent comment exist, for an addComment that looks either up before saving.
    db.Post.findById.mockReturnValue({ select: () => ({ lean: () => Promise.resolve({ _id: 'post-1', author: 'author-1' }) }) })
    db.Comment.exists.mockResolvedValue({ _id: 'parent-1' })
    db.Post.findOneAndUpdate.mockResolvedValue({ _id: 'post-1', activity: { total_comments: 1 } })
    db.Comment.findOneAndUpdate.mockResolvedValue({ commented_by: 'parent-author' })
    db.Notification.findOneAndUpdate.mockResolvedValue(null)
  })

  it('saves the images and the poll', async () => {
    const res = await send(reply({
      images: ['http://localhost:9000/kalamio-dev/one.webp', 'http://localhost:9000/kalamio-dev/two.webp'],
      poll: { question: 'Tea or coffee?', options: [{ text: 'Tea', votes: 0 }, { text: 'Coffee', votes: 0 }], total_votes: 0 },
    }))

    expect(res.status).toBe(200)
    expect(db.commentSaved).toHaveBeenCalledWith(expect.objectContaining({
      images: ['http://localhost:9000/kalamio-dev/one.webp', 'http://localhost:9000/kalamio-dev/two.webp'],
      poll: { question: 'Tea or coffee?', options: [{ text: 'Tea', votes: 0 }, { text: 'Coffee', votes: 0 }], total_votes: 0 },
    }))
    // The response carries them too, so the page can show the new reply with its media.
    expect(res.body).toMatchObject({
      images: ['http://localhost:9000/kalamio-dev/one.webp', 'http://localhost:9000/kalamio-dev/two.webp'],
      poll: { question: 'Tea or coffee?', options: [{ text: 'Tea', votes: 0 }, { text: 'Coffee', votes: 0 }], total_votes: 0 },
    })
  })

  it('saves them on a reply to a comment too', async () => {
    const res = await send(reply({
      replying_to: 'parent-1',
      images: ['http://localhost:9000/kalamio-dev/one.webp'],
      poll: { options: [{ text: 'Yes' }, { text: 'No' }] },
    }))

    expect(res.status).toBe(200)
    expect(db.commentSaved).toHaveBeenCalledWith(expect.objectContaining({
      parent: 'parent-1',
      isReply: true,
      images: ['http://localhost:9000/kalamio-dev/one.webp'],
      poll: { question: '', options: [{ text: 'Yes', votes: 0 }, { text: 'No', votes: 0 }], total_votes: 0 },
    }))
  })

  it('accepts the relative upload URLs a Codespace returns', async () => {
    const res = await send(reply({ images: ['/kalamio-dev/one.webp'] }))

    expect(res.status).toBe(200)
    expect(db.commentSaved).toHaveBeenCalledWith(expect.objectContaining({ images: ['/kalamio-dev/one.webp'] }))
  })

  it('strips HTML from the poll and starts it with no votes', async () => {
    const res = await send(reply({
      poll: {
        question: '<img src=x onerror=alert(1)>Best <b>day</b>?',
        options: [{ text: '<script>alert(1)</script>Monday', votes: 50 }, { text: 'Friday <i>night</i>', votes: 7 }],
        total_votes: 57,
      },
    }))

    expect(res.status).toBe(200)
    expect(db.commentSaved).toHaveBeenCalledWith(expect.objectContaining({
      poll: { question: 'Best day?', options: [{ text: 'Monday', votes: 0 }, { text: 'Friday night', votes: 0 }], total_votes: 0 },
    }))
  })

  it('still saves a comment without images or a poll', async () => {
    const res = await send(reply())

    expect(res.status).toBe(200)
    const saved = db.commentSaved.mock.calls[0][0]
    expect(saved.images).toEqual([])
    expect(saved.poll).toBeUndefined()
  })

  it('rejects more than 4 images', async () => {
    const images = ['a', 'b', 'c', 'd', 'e'].map((name) => `http://localhost:9000/kalamio-dev/${name}.webp`)

    const res = await send(reply({ images }))

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Maximum 4 images per comment')
    expect(db.commentSaved).not.toHaveBeenCalled()
  })

  it.each([
    ['another site', 'https://images.example.com/cat.png'],
    ['another bucket', 'http://localhost:9000/other-bucket/cat.png'],
    ['a protocol-relative URL', '//images.example.com/kalamio-dev/cat.png'],
  ])('rejects an image from %s', async (_, url) => {
    const res = await send(reply({ images: ['/kalamio-dev/one.webp', url] }))

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Images must be uploaded to Kalamio')
    expect(db.commentSaved).not.toHaveBeenCalled()
  })

  it.each([
    ['1 option', 1, 'Poll must have at least 2 options'],
    ['7 options', 7, 'Poll cannot have more than 6 options'],
  ])('rejects a poll with %s', async (_, count, error) => {
    const options = Array.from({ length: count }, (__, i) => ({ text: `Option ${i + 1}` }))

    const res = await send(reply({ poll: { question: 'Pick one', options } }))

    expect(res.status).toBe(403)
    expect(res.body.error).toBe(error)
    expect(db.commentSaved).not.toHaveBeenCalled()
  })

  it.each([
    ['images that are not text', { images: [{ url: '/kalamio-dev/one.webp' }] }],
    ['a poll without options', { poll: { question: 'Pick one' } }],
    ['poll options that are not a list', { poll: { question: 'Pick one', options: 'Tea, Coffee' } }],
    ['a poll option that is not text', { poll: { options: [{ text: 'Tea' }, { text: { $gt: '' } }] } }],
  ])('rejects %s before the controller runs', async (_, extra) => {
    const res = await send(reply(extra))

    expect(res.status).toBe(400)
    expect(db.commentSaved).not.toHaveBeenCalled()
  })
})
