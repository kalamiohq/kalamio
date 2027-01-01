import { describe, expect, it, vi } from 'vitest'

vi.mock('../Schema/Post.js', () => ({
  default: {
    find: vi.fn(() => ({
      select: () => Promise.resolve([{ _id: 'post-1' }, { _id: 'post-2' }]),
    })),
    deleteMany: vi.fn(),
  },
}))
vi.mock('../Schema/Blog.js', () => ({ default: {} }))
vi.mock('../Schema/User.js', () => ({ default: { findOneAndUpdate: vi.fn() } }))
vi.mock('../Schema/Publication.js', () => ({ default: { findByIdAndUpdate: vi.fn() } }))
vi.mock('../Schema/Notification.js', () => ({ default: { deleteMany: vi.fn() } }))
vi.mock('../Schema/Like.js', () => ({ default: { deleteMany: vi.fn() } }))
vi.mock('../Schema/Comment.js', () => ({ default: { deleteMany: vi.fn() } }))
vi.mock('../Schema/Collection.js', () => ({ default: { updateMany: vi.fn() } }))
vi.mock('../config/s3.js', () => ({ deleteMultipleFromS3: vi.fn() }))

import Collection from '../Schema/Collection.js'
import { bulkDeleteBlogs } from './blog.controller.js'

describe('bulkDeleteBlogs', () => {
  it('recounts collections after removing the deleted articles', async () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() }

    await bulkDeleteBlogs({ user: 'user-1', body: { blog_ids: ['a', 'b'] } }, res)

    expect(Collection.updateMany).toHaveBeenCalledWith(
      { 'articles.blog': { $in: ['post-1', 'post-2'] } },
            [
        { $set: { articles: { $filter: {
          input: '$articles',
          cond: { $not: [{ $in: ['$$this.blog', ['post-1', 'post-2']] }] },
        } } } },
        { $set: { total_articles: { $size: '$articles' } } },
      ],
      { updatePipeline: true },
    )
  })
})