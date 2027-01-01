import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'

// The /add-comment and /delete-comment pipelines (auth → Zod → controller) with the database mocked.
const db = vi.hoisted(() => ({
  commentSaved: vi.fn(),
  notificationSaved: vi.fn(),
  Comment: { exists: vi.fn(), findOne: vi.fn(), findOneAndUpdate: vi.fn(), findOneAndDelete: vi.fn() },
  Post: { findById: vi.fn(), findOneAndUpdate: vi.fn() },
  User: { findById: vi.fn() },
  Notification: { findOneAndUpdate: vi.fn(), findOneAndDelete: vi.fn() },
  Like: { deleteMany: vi.fn() },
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
    constructor(doc) { this.doc = doc }
    save() {
      db.notificationSaved(this.doc)
      return Promise.resolve(this.doc)
    }
  }
  return { default: Object.assign(Notification, db.Notification) }
})
vi.mock('../Schema/Post.js', () => ({ default: db.Post }))
vi.mock('../Schema/User.js', () => ({ default: db.User }))
vi.mock('../Schema/Like.js', () => ({ default: db.Like }))
vi.mock('../utils/notify.js', () => ({ emitNotification: vi.fn(), emitBlogUpdate: vi.fn() }))
// The feed-cache flush has its own tests (middleware/cache.test.js). Here it would call Upstash.
vi.mock('../middleware/cache.js', () => ({ invalidateCacheOnWrite: () => (req, res, next) => next() }))

import { emitNotification, emitBlogUpdate } from '../utils/notify.js'
import commentRoutes from './comment.routes.js'

const app = express().use(express.json()).use('/api/v1', commentRoutes)

// Mongoose's query.select().lean() chain, resolving to `value`.
const query = (value) => ({ select: () => ({ lean: () => Promise.resolve(value) }) })

describe('comment routes', () => {
  let token

  const send = (path, body, as = token) =>
    request(app).post(`/api/v1/${path}`).set('Authorization', `Bearer ${as}`).send(body)

  beforeAll(() => {
    process.env.JWT_ACCESS_SECRET = 'test-access-secret'
    token = jwt.sign({ id: 'reader-1' }, process.env.JWT_ACCESS_SECRET)
  })

  beforeEach(() => {
    vi.clearAllMocks()
    db.User.findById.mockReturnValue({ select: () => ({ lean: () => Promise.resolve({}) }) })
    db.Post.findById.mockReturnValue(query({ _id: 'post-1', author: 'author-1' }))
    db.Post.findOneAndUpdate.mockResolvedValue({ _id: 'post-1', activity: { total_comments: 1 } })
    db.Comment.exists.mockResolvedValue({ _id: 'parent-1' })
    db.Comment.findOneAndUpdate.mockResolvedValue({ commented_by: 'parent-author' })
    db.Comment.findOne.mockReturnValue(query({ commented_by: 'commenter-1', blog_id: 'post-1' }))
    db.Comment.findOneAndDelete.mockResolvedValue({ _id: 'comment-1', parent: null, blog_id: 'post-1', children: [] })
    db.Notification.findOneAndUpdate.mockResolvedValue(null)
    db.Notification.findOneAndDelete.mockResolvedValue(null)
    db.Like.deleteMany.mockResolvedValue({ deletedCount: 0 })
  })

  describe('POST /add-comment', () => {
    it("stores the post's author from the post, whatever blog_author the request sends", async () => {
      const res = await send('add-comment', { _id: 'post-1', comment: 'Nice post', blog_author: 'someone-else' })

      expect(res.status).toBe(200)
      expect(db.Post.findById).toHaveBeenCalledWith('post-1')
      expect(db.commentSaved).toHaveBeenCalledWith(expect.objectContaining({
        blog_id: 'post-1', blog_author: 'author-1', commented_by: 'reader-1',
      }))
      expect(db.notificationSaved).toHaveBeenCalledWith(expect.objectContaining({
        type: 'comment', notification_for: 'author-1', user: 'reader-1',
      }))
    })

    it('accepts a request without blog_author', async () => {
      const res = await send('add-comment', { _id: 'post-1', comment: 'Nice post' })

      expect(res.status).toBe(200)
      expect(db.commentSaved).toHaveBeenCalledWith(expect.objectContaining({ blog_author: 'author-1' }))
    })

    it.each([
      ['comment', 'author-1', {}],
      ['reply', 'parent-author', { replying_to: 'parent-1' }],
    ])('suppresses muted %s notifications but still saves the comment', async (type, recipientId, extra) => {
      db.User.findById.mockReturnValue(query({ notification_preferences: { [type]: { in_app: false } } }))
      const res = await send('add-comment', { _id: 'post-1', comment: 'Nice post', ...extra })

      expect(res.status).toBe(200)
      expect(db.commentSaved).toHaveBeenCalled()
      expect(db.User.findById).toHaveBeenCalledWith(recipientId)
      expect(db.notificationSaved).not.toHaveBeenCalled()
      expect(emitNotification).not.toHaveBeenCalled()
      expect(emitBlogUpdate).toHaveBeenCalled()
    })

    it('returns 404 and saves nothing for a post that does not exist', async () => {
      db.Post.findById.mockReturnValue(query(null))

      const res = await send('add-comment', { _id: 'missing-post', comment: 'Hello', blog_author: 'author-1' })

      expect(res.status).toBe(404)
      expect(db.commentSaved).not.toHaveBeenCalled()
      expect(db.notificationSaved).not.toHaveBeenCalled()
    })

    it('returns 404 and saves nothing for a reply to a comment that is not on this post', async () => {
      db.Comment.exists.mockResolvedValue(null)

      const res = await send('add-comment', { _id: 'post-1', comment: 'Reply', replying_to: 'comment-elsewhere' })

      expect(res.status).toBe(404)
      expect(db.Comment.exists).toHaveBeenCalledWith({ _id: 'comment-elsewhere', blog_id: 'post-1' })
      expect(db.commentSaved).not.toHaveBeenCalled()
    })

    it("notifies the parent comment's author and links only the replier's own notification", async () => {
      const res = await send('add-comment', {
        _id: 'post-1', comment: 'Reply', blog_author: 'commenter-9', replying_to: 'parent-1', notification_id: 'notification-1',
      })

      expect(res.status).toBe(200)
      expect(db.commentSaved).toHaveBeenCalledWith(expect.objectContaining({
        blog_author: 'author-1', parent: 'parent-1', isReply: true,
      }))
      expect(db.notificationSaved).toHaveBeenCalledWith(expect.objectContaining({
        type: 'reply', notification_for: 'parent-author',
      }))
      expect(db.Notification.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: 'notification-1', notification_for: 'reader-1' },
        { reply: 'comment-new' },
      )
    })

    it('rejects an object-valued _id before reading the database', async () => {
      const res = await send('add-comment', { _id: { $ne: null }, comment: 'Hello' })

      expect(res.status).toBe(400)
      expect(db.Post.findById).not.toHaveBeenCalled()
    })
  })

  describe('POST /delete-comment', () => {
    it("lets the post's author delete a comment, checking the author on the post", async () => {
      db.Comment.findOne.mockReturnValue(query({ commented_by: 'commenter-1', blog_id: 'post-1', blog_author: 'commenter-9' }))
      db.Post.findById.mockReturnValue(query({ _id: 'post-1', author: 'reader-1' }))

      const res = await send('delete-comment', { _id: 'comment-1' })

      expect(res.status).toBe(200)
      expect(db.Post.findById).toHaveBeenCalledWith('post-1')
      expect(db.Comment.findOneAndDelete).toHaveBeenCalledWith({ _id: 'comment-1' })
    })

    it('refuses anyone else, even a user the comment names as blog_author', async () => {
      db.Comment.findOne.mockReturnValue(query({ commented_by: 'commenter-1', blog_id: 'post-1', blog_author: 'reader-1' }))

      const res = await send('delete-comment', { _id: 'comment-1' })

      expect(res.status).toBe(403)
      expect(db.Comment.findOneAndDelete).not.toHaveBeenCalled()
    })

    it('lets the commenter delete their own comment without reading the post', async () => {
      db.Comment.findOne.mockReturnValue(query({ commented_by: 'reader-1', blog_id: 'post-1' }))

      const res = await send('delete-comment', { _id: 'comment-1' })

      expect(res.status).toBe(200)
      expect(db.Post.findById).not.toHaveBeenCalled()
      expect(db.Comment.findOneAndDelete).toHaveBeenCalledWith({ _id: 'comment-1' })
    })

    it('returns 404 for a comment that does not exist', async () => {
      db.Comment.findOne.mockReturnValue(query(null))

      const res = await send('delete-comment', { _id: 'missing-comment' })

      expect(res.status).toBe(404)
      expect(db.Comment.findOneAndDelete).not.toHaveBeenCalled()
    })
  })
})
