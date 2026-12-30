import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../Schema/Collection.js', () => ({
  default: {
    findById: vi.fn(),
  },
}))

vi.mock('../Schema/Post.js', () => ({
  default: {
    find: vi.fn(),
  },
}))

vi.mock('../Schema/Publication.js', () => ({
  default: {},
}))

import Collection from '../Schema/Collection.js'
import Post from '../Schema/Post.js'
import { getCollection } from './collection.controller.js'

const mockRes = () => {
  const res = {}
  res.status = vi.fn(() => res)
  res.json = vi.fn(() => res)
  return res
}

const mockCollectionFindById = (doc) => {
  const populatePublication = vi.fn(() => Promise.resolve(doc))
  const populateOwner = vi.fn(() => ({ populate: populatePublication }))
  Collection.findById.mockReturnValue({ populate: populateOwner })
}

const mockPostFind = (docs) => {
  const populate = vi.fn(() => Promise.resolve(docs))
  const select = vi.fn(() => ({ populate }))
  Post.find.mockReturnValue({ select })
  return { select, populate }
}

describe('getCollection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('selects type and card fields instead of post_type and preserves order', async () => {
    const shortPost = {
      _id: 'post-short',
      blog_id: 'tp-abc',
      type: 'text_post',
      text_content: 'Hello world',
      images: ['https://cdn.example.com/a.jpg'],
      poll: { question: 'Pick one', options: [{ text: 'A', votes: 1 }], total_votes: 1 },
      edited: true,
      activity: { total_likes: 2, total_comments: 1 },
      publishedAt: '2026-12-01T10:00:00.000Z',
      author: { personal_info: { fullname: 'Ada Lovelace', username: 'ada', profile_img: '' } },
    }
    const article = {
      _id: 'post-blog',
      blog_id: 'my-article',
      type: 'blog',
      title: 'My Article',
      des: 'Summary',
      banner: 'https://cdn.example.com/banner.jpg',
      tags: ['tech'],
      readTime: 4,
      edited: false,
      activity: { total_likes: 5, total_comments: 0 },
      publishedAt: '2026-12-02T10:00:00.000Z',
      author: { personal_info: { fullname: 'Ada Lovelace', username: 'ada', profile_img: '' } },
    }

    mockCollectionFindById({
      _id: 'col-1',
      title: 'Saved',
      description: '',
      cover_image: '',
      slug: 'saved',
      owner: { _id: 'user-1', personal_info: { fullname: 'Ada', username: 'ada', profile_img: '' } },
      publication: null,
      type: 'user',
      visibility: 'public',
      is_default: false,
      total_articles: 3,
      createdAt: '2026-12-01T00:00:00.000Z',
      articles: [
        { blog: 'post-blog', added_at: '2026-12-02', order: 2 },
        { blog: 'post-missing', added_at: '2026-12-02', order: 3 },
        { blog: 'post-short', added_at: '2026-12-01', order: 1 },
      ],
    })
    const { select } = mockPostFind([article, shortPost])

    const req = { user: 'user-1', body: { collection_id: 'col-1', page: 1 } }
    const res = mockRes()

    await getCollection(req, res)

    expect(select).toHaveBeenCalledTimes(1)
    const selectedFields = select.mock.calls[0][0].split(/\s+/)
    expect(selectedFields).not.toContain('post_type')
    expect(selectedFields).toEqual(
      expect.arrayContaining(['type', 'images', 'poll', 'edited', 'readTime', 'text_content']),
    )

    expect(res.status).toHaveBeenCalledWith(200)
    const payload = res.json.mock.calls[0][0]
    expect(payload.articles.map((a) => a.blog)).toEqual([shortPost, article])
    expect(payload.articles[0].blog.type).toBe('text_post')
    expect(payload.articles[0].blog.images).toEqual(shortPost.images)
    expect(payload.articles[0].blog.poll).toEqual(shortPost.poll)
    expect(payload.articles[1].blog.readTime).toBe(4)
  })
})
