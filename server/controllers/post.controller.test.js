import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../Schema/Post.js', () => ({
  default: {
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
  },
}))

vi.mock('../Schema/User.js', () => ({
  default: { findOneAndUpdate: vi.fn(), findById: vi.fn() },
}))

const notificationSaved = vi.hoisted(() => vi.fn())

vi.mock('../Schema/Notification.js', () => {
  class Notification {
    constructor(doc) { this.doc = doc }
    save() {
      notificationSaved(this.doc)
      return Promise.resolve(this.doc)
    }
  }
  Notification.deleteMany = vi.fn()
  return { default: Notification }
})

vi.mock('../Schema/Like.js', () => ({
  default: { deleteMany: vi.fn(), updateOne: vi.fn() },
}))

vi.mock('../Schema/Comment.js', () => ({
  default: { deleteMany: vi.fn() },
}))
vi.mock('../Schema/Collection.js', () => ({
  default: { updateMany: vi.fn() },
}))
vi.mock('../config/s3.js', () => ({ deleteMultipleFromS3: vi.fn() }))
vi.mock('../utils/notify.js', () => ({ emitNotification: vi.fn(), emitBlogUpdate: vi.fn() }))
vi.mock('../services/notification-email.service.js', async importOriginal => ({
  ...await importOriginal(),
  deliverNotificationEmail: vi.fn(),
}))

import Post from '../Schema/Post.js'
import User from '../Schema/User.js'
import Notification from '../Schema/Notification.js'
import Like from '../Schema/Like.js'
import Comment from '../Schema/Comment.js'
import Collection from '../Schema/Collection.js'
import { emitNotification, emitBlogUpdate } from '../utils/notify.js'
import { deliverNotificationEmail } from '../services/notification-email.service.js'
import { getPostActivity, deletePost, likePost } from './post.controller.js'

const mockRes = () => {
  const res = {}
  res.status = vi.fn(() => res)
  res.json = vi.fn(() => res)
  return res
}

// findOne(...).select(...).lean() → resolves to `doc`; returns the select spy for assertions.
const mockFindOne = (doc) => {
  const select = vi.fn(() => ({ lean: vi.fn(() => Promise.resolve(doc)) }))
  Post.findOne.mockReturnValue({ select })
  return select
}

describe('getPostActivity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns the counts and the poll tally', async () => {
    const poll = { options: [{ text: 'Yes', votes: 2 }], total_votes: 2 }
    mockFindOne({ activity: { total_likes: 5, total_comments: 3 }, poll })
    const res = mockRes()

    await getPostActivity({ body: { blog_id: 'my-post' } }, res)

    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ activity: { total_likes: 5, total_comments: 3 }, poll })
  })

  it('reads only published posts, and only the numbers it returns', async () => {
    const select = mockFindOne({ activity: { total_likes: 0, total_comments: 0 } })

    await getPostActivity({ body: { blog_id: 'my-post' } }, mockRes())

    expect(Post.findOne).toHaveBeenCalledWith({ blog_id: { $eq: 'my-post' }, draft: false })
    expect(select).toHaveBeenCalledWith('activity.total_likes activity.total_comments poll')
  })

  it('returns 404 for a missing post or a draft', async () => {
    mockFindOne(null)
    const res = mockRes()

    await getPostActivity({ body: { blog_id: 'a-draft' } }, res)

    expect(res.status).toHaveBeenCalledWith(404)
  })
})

describe('deletePost', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Notification.deleteMany.mockResolvedValue({})
    Like.deleteMany.mockResolvedValue({})
    Comment.deleteMany.mockResolvedValue({})
    Collection.updateMany.mockResolvedValue({})
  })

  it('waits for the author post count update before responding', async () => {
    Post.findOneAndUpdate.mockResolvedValue({
      _id: 'post-1',
      type: 'blog',
      draft: false,
    })

    const { promise, resolve } = Promise.withResolvers()
    User.findOneAndUpdate.mockReturnValue(promise)

    const req = {
      user: 'author-1',
      body: { blog_id: 'test-post' },
    }
    const res = mockRes()

    deletePost(req, res)

    await vi.waitFor(() => {
      expect(User.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: 'author-1' },
        {
          $pull: { blogs: 'post-1' },
          $inc: { 'account_info.total_posts': -1 },
        },
      )
    })

    expect(res.json).not.toHaveBeenCalled()

    resolve({})

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith({ status: 'done' })
    })
  })

  it.each([
    ['draft article', { _id: 'post-draft', type: 'blog', draft: true }],
    ['short post', { _id: 'post-short', type: 'text_post', draft: false }],
  ])('does not decrement account_info.total_posts when deleting a %s', async (_label, doc) => {
    Post.findOneAndUpdate.mockResolvedValue(doc)
    User.findOneAndUpdate.mockResolvedValue({})

    const req = { user: 'author-1', body: { blog_id: 'test-post' } }
    const res = mockRes()

    deletePost(req, res)

    await vi.waitFor(() => {
      expect(User.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: 'author-1' },
        { $pull: { blogs: doc._id } },
      )
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith({ status: 'done' })
    })
  })
})

describe('likePost notification preferences', () => {
  const blog = { _id: 'post-1', author: 'author-1', activity: { total_likes: 1 } }
  const req = { user: 'reader-1', body: { _id: blog._id, isLikedByUser: false } }
  const notification = { type: 'like', blog: blog._id, notification_for: blog.author, user: req.user }

  beforeEach(() => {
    vi.clearAllMocks()
    Like.updateOne.mockResolvedValue({ upsertedCount: 1 })
    Post.findOneAndUpdate.mockResolvedValue(blog)
  })

  it.each([
    { like: { in_app: false, email: true } },
    { mute_all: true, like: { in_app: true, email: true } },
  ])('skips inbox and socket notifications for %j without changing engagement or the email path', async preferences => {
    const recipient = { personal_info: { email: 'author@example.test' }, account_status: { status: 'active' }, notification_preferences: preferences }
    const select = vi.fn(() => ({ lean: () => Promise.resolve(recipient) }))
    User.findById.mockReturnValue({ select })
    const res = mockRes()

    await likePost(req, res)

    expect(User.findById).toHaveBeenCalledExactlyOnceWith(blog.author)
    expect(select).toHaveBeenCalledWith('personal_info.email notification_preferences account_status.status')
    expect(notificationSaved).not.toHaveBeenCalled()
    expect(emitNotification).not.toHaveBeenCalled()
    expect(deliverNotificationEmail).toHaveBeenCalledWith(notification, { recipient, post: blog })
    expect(emitBlogUpdate).toHaveBeenCalledWith(req, blog._id, { total_likes: 1 })
    expect(res.status).toHaveBeenCalledWith(200)
    expect(res.json).toHaveBeenCalledWith({ liked_by_user: true, total_likes: 1 })
  })

  it('keeps the like committed when recipient lookup fails, without bypassing preferences', async () => {
    User.findById.mockReturnValue({ select: () => ({ lean: () => Promise.reject(new Error('lookup failed')) }) })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = mockRes()
    try {
      await likePost(req, res)
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith({ liked_by_user: true, total_likes: 1 })
      expect(notificationSaved).not.toHaveBeenCalled()
      expect(emitNotification).not.toHaveBeenCalled()
      expect(deliverNotificationEmail).not.toHaveBeenCalled()
    } finally {
      error.mockRestore()
    }
  })

  it('still saves and emits likes for existing accounts with no preferences', async () => {
    const recipient = { personal_info: { email: 'author@example.test' }, account_status: { status: 'active' } }
    User.findById.mockReturnValue({ select: () => ({ lean: () => Promise.resolve(recipient) }) })

    await likePost(req, mockRes())

    expect(notificationSaved).toHaveBeenCalledWith(notification)
    expect(emitNotification).toHaveBeenCalledWith(req, blog.author, { type: 'like' })
    expect(deliverNotificationEmail).toHaveBeenCalledWith(notification, { recipient, post: blog })
  })
})
