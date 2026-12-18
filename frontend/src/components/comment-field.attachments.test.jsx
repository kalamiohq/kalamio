import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { http, HttpResponse } from 'msw'
import { server } from '../test/msw/server'
import { API } from '../test/msw/handlers'

// Replies to short posts can carry images and a poll. The comment is posted through the real api
// client and MSW. Only the S3 upload is mocked: jsdom can't compress images.

vi.mock('../App', async () => {
  const { createContext } = await import('react')
  return { UserContext: createContext({}) }
})

vi.mock('../pages/blog.page', async () => {
  const { createContext } = await import('react')
  return { BlogContext: createContext({}) }
})

vi.mock('../common/aws', () => ({ uploadImage: vi.fn() }))

vi.mock('react-hot-toast', () => ({
  default: { error: vi.fn(), success: vi.fn(), loading: vi.fn(), dismiss: vi.fn() },
}))

import toast from 'react-hot-toast'
import { uploadImage } from '../common/aws'
import { UserContext } from '../App'
import CommentField from './comment-field.component'

const post = {
  _id: 'post-1',
  text_content: 'Hot take: to-do apps make adding tasks easier than finishing them.',
  publishedAt: '2026-11-23T00:00:00.000Z',
  author: { _id: 'author-1', personal_info: { fullname: 'Kenji Watanabe', username: 'kenji', profile_img: '' } },
}

const IMAGE_URL = 'http://localhost:9000/kalamio-dev/photo.webp'

// The /add-comment request bodies the test sent.
let sent

const renderReply = (props = {}) => render(
  <QueryClientProvider client={new QueryClient()}>
    <UserContext.Provider value={{ userAuth: { access_token: 'token', username: 'reader', fullname: 'Reader One', profile_img: '' } }}>
      <CommentField action="comment" defaultOpen customBlogData={post} onCommentPosted={vi.fn()} {...props} />
    </UserContext.Provider>
  </QueryClientProvider>,
)

describe('CommentField attachments', () => {
  beforeEach(() => {
    sent = []
    server.use(http.post(`${API}/add-comment`, async ({ request }) => {
      const body = await request.json()
      sent.push(body)
      return HttpResponse.json({ _id: 'comment-1', comment: body.comment, commentedAt: '2026-12-13T00:00:00.000Z', children: [], images: body.images || [], poll: body.poll })
    }))
    uploadImage.mockResolvedValue(IMAGE_URL)
  })

  afterEach(cleanup)

  it('replies with an image', async () => {
    const user = userEvent.setup()
    renderReply({ allowAttachments: true })

    await user.type(screen.getByPlaceholderText('Leave a comment...'), 'Here is mine')
    await user.upload(document.querySelector('input[type="file"]'), new File(['x'], 'photo.png', { type: 'image/png' }))
    expect(await screen.findByAltText('Upload 1')).toHaveAttribute('src', IMAGE_URL)

    await user.click(screen.getByRole('button', { name: 'Post' }))

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({ _id: 'post-1', blog_author: 'author-1', comment: 'Here is mine', images: [IMAGE_URL] })
  })

  it('replies with a poll', async () => {
    const user = userEvent.setup()
    renderReply({ allowAttachments: true })

    await user.type(screen.getByPlaceholderText('Leave a comment...'), 'Settle this')
    await user.click(screen.getByRole('button', { name: 'Add poll' }))
    await user.type(screen.getByLabelText('Poll question'), 'Tea or coffee?')
    await user.type(screen.getByLabelText('Option 1'), 'Tea')
    await user.type(screen.getByLabelText('Option 2'), 'Coffee')
    await user.click(screen.getByRole('button', { name: 'Post' }))

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(sent[0]).toEqual({
      _id: 'post-1',
      blog_author: 'author-1',
      comment: 'Settle this',
      poll: { question: 'Tea or coffee?', options: [{ text: 'Tea', votes: 0 }, { text: 'Coffee', votes: 0 }], total_votes: 0 },
    })
  })

  it('asks for a second poll option instead of posting', async () => {
    const user = userEvent.setup()
    renderReply({ allowAttachments: true })

    await user.type(screen.getByPlaceholderText('Leave a comment...'), 'Settle this')
    await user.click(screen.getByRole('button', { name: 'Add poll' }))
    await user.type(screen.getByLabelText('Option 1'), 'Tea')
    await user.click(screen.getByRole('button', { name: 'Post' }))

    expect(toast.error).toHaveBeenCalledWith('Poll needs at least 2 options')
    expect(sent).toHaveLength(0)
  })

  it('asks before closing a reply that only has an image', async () => {
    const user = userEvent.setup()
    renderReply({ allowAttachments: true })

    await user.upload(document.querySelector('input[type="file"]'), new File(['x'], 'photo.png', { type: 'image/png' }))
    await screen.findByAltText('Upload 1')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.getByText('Discard comment?')).toBeInTheDocument()
  })

  it('offers no images or poll on other comments, such as on articles', () => {
    renderReply()

    expect(screen.queryByRole('button', { name: 'Add images' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add poll' })).not.toBeInTheDocument()
  })
})
