import { describe, expect, it, vi } from 'vitest'

vi.mock('../Schema/Post.js', () => ({
  default: { findOneAndUpdate: vi.fn(() => Promise.resolve({ _id: 'post-1' })) },
}))
vi.mock('../Schema/User.js', () => ({ default: { findOneAndUpdate: vi.fn(() => Promise.resolve()) } }))
vi.mock('../Schema/Publication.js', () => ({ default: { findByIdAndUpdate: vi.fn(() => Promise.resolve()) } }))
vi.mock('../Schema/Notification.js', () => ({ default: { deleteMany: vi.fn(() => Promise.resolve()) } }))
vi.mock('../Schema/Like.js', () => ({ default: { deleteMany: vi.fn(() => Promise.resolve()) } }))
vi.mock('../Schema/Comment.js', () => ({ default: { deleteMany: vi.fn(() => Promise.resolve()) } }))
vi.mock('../Schema/Collection.js', () => ({ default: { updateMany: vi.fn(() => Promise.resolve()) } }))
vi.mock('../config/s3.js', () => ({ deleteMultipleFromS3: vi.fn() }))

import Collection from '../Schema/Collection.js'
import { deletePost } from './post.controller.js'

describe('deletePost', () => {
  it('removes the post from collections and recounts', async () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() }

    deletePost({ user: 'user-1', body: { blog_id: 'slug-1' } }, res)

    await vi.waitFor(() => expect(res.json).toHaveBeenCalled())
    expect(Collection.updateMany).toHaveBeenCalledWith(
      { 'articles.blog': 'post-1' },
      [
        { $set: { articles: { $filter: {
          input: '$articles',
          cond: { $ne: ['$$this.blog', 'post-1'] },
        } } } },
        { $set: { total_articles: { $size: '$articles' } } },
      ],
      { updatePipeline: true },
    )
  })

  it('still responds and logs if collection cleanup fails', async () => {
    Collection.updateMany.mockRejectedValueOnce(new Error('db down'))
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() }
    const log = { error: vi.fn() }

    deletePost({ user: 'user-1', body: { blog_id: 'slug-1' }, log }, res)

    await vi.waitFor(() => expect(res.json).toHaveBeenCalled())
    expect(log.error).toHaveBeenCalled()
  })
})