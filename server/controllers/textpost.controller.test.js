import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../Schema/TextPost.js', () => ({
  default: {
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
  },
}))

vi.mock('../Schema/PollVote.js', () => ({
  default: {
    findOne: vi.fn(),
    find: vi.fn(),
  },
}))

vi.mock('../Schema/User.js', () => ({
  default: {
    findOneAndUpdate: vi.fn(),
    find: vi.fn(),
  },
}))

vi.mock('../Schema/Notification.js', () => ({
  default: {
    findOne: vi.fn(),
  },
}))

vi.mock('../Schema/Publication.js', () => ({
  default: {},
}))

vi.mock('../utils/notify.js', () => ({
  emitNotification: vi.fn(),
  emitBlogUpdate: vi.fn(),
}))

vi.mock('../services/notification-email.service.js', () => ({
  deliverNotificationEmail: vi.fn(),
  isActiveNotificationRecipient: vi.fn(),
  isNotificationEmailEnabled: vi.fn(),
}))

import TextPost from '../Schema/TextPost.js'
import { createTextPost } from './textpost.controller.js'

const mockRes = () => {
  const res = {}
  res.status = vi.fn(() => res)
  res.json = vi.fn(() => res)
  return res
}

describe('createTextPost (edit poll behavior)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps the stored poll and votes when question and options are unchanged', async () => {
    const storedPoll = {
      question: 'Best language?',
      options: [
        { text: 'JavaScript', votes: 3 },
        { text: 'Python', votes: 5 },
      ],
      total_votes: 8,
    }

    TextPost.findOne.mockResolvedValue({
      blog_id: 'tp-123',
      author: 'author-1',
      draft: false,
      poll: storedPoll,
    })
    TextPost.findOneAndUpdate.mockResolvedValue({ blog_id: 'tp-123' })

    const req = {
      user: 'author-1',
      body: {
        id: 'tp-123',
        text_content: 'Fixed a typo in the post',
        poll: {
          question: 'Best language?',
          options: [
            { text: 'JavaScript', votes: 0 },
            { text: 'Python', votes: 0 },
          ],
        },
      },
    }
    const res = mockRes()

    createTextPost(req, res)

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith({ id: 'tp-123' })
    })

    expect(TextPost.findOneAndUpdate).toHaveBeenCalledTimes(1)
    const [filter, updateData] = TextPost.findOneAndUpdate.mock.calls[0]
    expect(filter).toEqual({ blog_id: 'tp-123', author: 'author-1' })
    expect(updateData).toMatchObject({
      text_content: 'Fixed a typo in the post',
      edited: true,
    })
    expect(updateData).not.toHaveProperty('poll')
  })

  it('returns 400 when editing poll options after votes have been cast', async () => {
    const storedPoll = {
      question: 'Best language?',
      options: [
        { text: 'JavaScript', votes: 2 },
        { text: 'Python', votes: 1 },
      ],
      total_votes: 3,
    }

    TextPost.findOne.mockResolvedValue({
      blog_id: 'tp-123',
      author: 'author-1',
      draft: false,
      poll: storedPoll,
    })

    const req = {
      user: 'author-1',
      body: {
        id: 'tp-123',
        text_content: 'Updated text',
        poll: {
          question: 'Best language?',
          options: [
            { text: 'JavaScript' },
            { text: 'Rust' },
          ],
        },
      },
    }
    const res = mockRes()

    createTextPost(req, res)

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(400)
      expect(res.json).toHaveBeenCalledWith({
        error: 'Cannot edit a poll after votes have been cast',
      })
    })

    expect(TextPost.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('returns 400 when editing the poll question after votes have been cast', async () => {
    const storedPoll = {
      question: 'Best language?',
      options: [
        { text: 'JavaScript', votes: 1 },
        { text: 'Python', votes: 0 },
      ],
      total_votes: 1,
    }

    TextPost.findOne.mockResolvedValue({
      blog_id: 'tp-123',
      author: 'author-1',
      draft: false,
      poll: storedPoll,
    })

    const req = {
      user: 'author-1',
      body: {
        id: 'tp-123',
        text_content: 'Updated text',
        poll: {
          question: 'Favorite language?',
          options: [
            { text: 'JavaScript' },
            { text: 'Python' },
          ],
        },
      },
    }
    const res = mockRes()

    createTextPost(req, res)

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(400)
      expect(res.json).toHaveBeenCalledWith({
        error: 'Cannot edit a poll after votes have been cast',
      })
    })

    expect(TextPost.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('returns 400 when removing a poll after votes have been cast', async () => {
    const storedPoll = {
      question: 'Best language?',
      options: [
        { text: 'JavaScript', votes: 1 },
        { text: 'Python', votes: 0 },
      ],
      total_votes: 1,
    }

    TextPost.findOne.mockResolvedValue({
      blog_id: 'tp-123',
      author: 'author-1',
      draft: false,
      poll: storedPoll,
    })

    const req = {
      user: 'author-1',
      body: {
        id: 'tp-123',
        text_content: 'Removed poll',
      },
    }
    const res = mockRes()

    createTextPost(req, res)

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(400)
      expect(res.json).toHaveBeenCalledWith({
        error: 'Cannot edit a poll after votes have been cast',
      })
    })

    expect(TextPost.findOneAndUpdate).not.toHaveBeenCalled()
  })

  it('saves updated poll when the stored poll has no votes yet', async () => {
    const storedPoll = {
      question: 'Best language?',
      options: [
        { text: 'JavaScript', votes: 0 },
        { text: 'Python', votes: 0 },
      ],
      total_votes: 0,
    }

    TextPost.findOne.mockResolvedValue({
      blog_id: 'tp-123',
      author: 'author-1',
      draft: false,
      poll: storedPoll,
    })
    TextPost.findOneAndUpdate.mockResolvedValue({ blog_id: 'tp-123' })

    const req = {
      user: 'author-1',
      body: {
        id: 'tp-123',
        text_content: 'Updated poll',
        poll: {
          question: 'Favorite language?',
          options: [
            { text: 'JavaScript' },
            { text: 'Go' },
          ],
        },
      },
    }
    const res = mockRes()

    createTextPost(req, res)

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith({ id: 'tp-123' })
    })

    expect(TextPost.findOneAndUpdate).toHaveBeenCalledWith(
      { blog_id: 'tp-123', author: 'author-1' },
      expect.objectContaining({
        text_content: 'Updated poll',
        poll: {
          question: 'Favorite language?',
          options: [
            { text: 'JavaScript', votes: 0 },
            { text: 'Go', votes: 0 },
          ],
          total_votes: 0,
        },
        edited: true,
      }),
    )
  })

  it('unsets poll when removing a poll that has no votes yet', async () => {
    const storedPoll = {
      question: 'Best language?',
      options: [
        { text: 'JavaScript', votes: 0 },
        { text: 'Python', votes: 0 },
      ],
      total_votes: 0,
    }

    TextPost.findOne.mockResolvedValue({
      blog_id: 'tp-123',
      author: 'author-1',
      draft: false,
      poll: storedPoll,
    })
    TextPost.findOneAndUpdate.mockResolvedValue({ blog_id: 'tp-123' })

    const req = {
      user: 'author-1',
      body: {
        id: 'tp-123',
        text_content: 'Removed poll',
        poll: null,
      },
    }
    const res = mockRes()

    createTextPost(req, res)

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith({ id: 'tp-123' })
    })

    expect(TextPost.findOneAndUpdate).toHaveBeenCalledTimes(1)
    const [filter, updateData] = TextPost.findOneAndUpdate.mock.calls[0]
    expect(filter).toEqual({
      blog_id: 'tp-123',
      author: 'author-1',
      'poll.total_votes': { $not: { $gt: 0 } },
      'poll.options': { $not: { $elemMatch: { votes: { $gt: 0 } } } },
    })
    expect(updateData).toMatchObject({
      text_content: 'Removed poll',
      edited: true,
      $unset: { poll: 1 },
    })
    expect(updateData).not.toHaveProperty('poll')
  })

  it('returns 409 when a vote lands before the poll is unset', async () => {
    TextPost.findOne.mockResolvedValue({
      blog_id: 'tp-123',
      author: 'author-1',
      draft: false,
      poll: { question: 'Q?', options: [{ text: 'A', votes: 0 }, { text: 'B', votes: 0 }], total_votes: 0 },
    })
    TextPost.findOneAndUpdate.mockResolvedValue(null)

    const req = { user: 'author-1', body: { id: 'tp-123', text_content: 'Removed poll', poll: null } }
    const res = mockRes()

    createTextPost(req, res)

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(409)
    })
  })

  it('does not add $unset when editing a post that has no poll', async () => {
    TextPost.findOne.mockResolvedValue({
      blog_id: 'tp-123',
      author: 'author-1',
      draft: false,
    })
    TextPost.findOneAndUpdate.mockResolvedValue({ blog_id: 'tp-123' })

    const req = {
      user: 'author-1',
      body: {
        id: 'tp-123',
        text_content: 'Edited text only',
        poll: null,
      },
    }
    const res = mockRes()

    createTextPost(req, res)

    await vi.waitFor(() => {
      expect(res.status).toHaveBeenCalledWith(200)
      expect(res.json).toHaveBeenCalledWith({ id: 'tp-123' })
    })

    const [, updateData] = TextPost.findOneAndUpdate.mock.calls[0]
    expect(updateData).not.toHaveProperty('poll')
    expect(updateData).not.toHaveProperty('$unset')
  })
})
