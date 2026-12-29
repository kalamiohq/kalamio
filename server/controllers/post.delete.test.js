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
  it('removes the deleted post from collections', async () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() }

    deletePost({ user: 'user-1', body: { blog_id: 'slug-1' } }, res)

    await vi.waitFor(() => expect(res.json).toHaveBeenCalled())
    expect(Collection.updateMany).toHaveBeenCalledWith(
      { 'articles.blog': 'post-1' },
      { $pull: { articles: { blog: 'post-1' } }, $inc: { total_articles: -1 } },
    )
  })
})