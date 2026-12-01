import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../App', async () => {
  const { createContext } = await import('react')
  return { UserContext: createContext({ userAuth: { access_token: null } }) }
})

const likeStatus = vi.hoisted(() => ({ liked: false }))

vi.mock('../hooks/queries', () => ({
  useLikeStatus: () => ({ data: likeStatus.liked }),
  usePollVoteStatus: () => ({ data: null }),
}))

vi.mock('../hooks/mutations', () => ({
  useLikeBlog: () => ({ mutate: vi.fn(), isPending: false }),
  useVotePoll: () => ({ mutate: vi.fn(), isPending: false }),
}))

vi.mock('../common/api', () => ({ default: { post: vi.fn(), get: vi.fn() } }))
vi.mock('./post-menu.component', () => ({ default: () => null }))
vi.mock('./comment-field.component', () => ({ default: () => null }))
vi.mock('./save-modal.component', () => ({ default: () => null }))
vi.mock('./poll-voters-modal.component', () => ({ default: () => null }))

import BlogPostCard from './blog-post.component'
import TextPostCard from './text-post-card.component'

afterEach(() => {
  cleanup()
  likeStatus.liked = false
})

const author = { fullname: 'Ada Lovelace', username: 'ada', profile_img: '' }

const blog = (activity) => ({
  _id: 'id-1',
  blog_id: 'blog-1',
  title: 'A post',
  des: 'Short description',
  banner: '',
  tags: [],
  publishedAt: '2026-10-28T12:00:00.000Z',
  readTime: 2,
  activity,
})

const textPost = (activity) => ({
  _id: 'id-2',
  blog_id: 'text-1',
  text_content: 'A short thought',
  images: [],
  publishedAt: '2026-10-28T12:00:00.000Z',
  activity,
})

const cards = [
  ['BlogPostCard', (activity) => <BlogPostCard content={blog(activity)} author={author} />],
  ['TextPostCard', (activity) => <TextPostCard content={textPost(activity)} author={author} />],
]

describe.each(cards)('%s like and comment counts', (_name, card) => {
  const renderCard = (activity) => render(<MemoryRouter>{card(activity)}</MemoryRouter>)

  it('shows only the icons when there are no likes or comments', () => {
    renderCard({ total_likes: 0, total_comments: 0 })

    const like = screen.getByRole('button', { name: 'Like' })
    const comment = screen.getByRole('button', { name: 'Comment' })
    // The only text is the screen-reader label, and there is no empty number element.
    expect(like).toHaveTextContent(/^Like$/)
    expect(comment).toHaveTextContent(/^Comment$/)
    expect(like.querySelectorAll('span:not(.sr-only)')).toHaveLength(0)
    expect(comment.querySelectorAll('span:not(.sr-only)')).toHaveLength(0)
    expect(screen.queryByText('0')).not.toBeInTheDocument()
  })

  it('shows the numbers from 1 up and keeps the count in the accessible name', () => {
    renderCard({ total_likes: 1, total_comments: 3 })

    const like = screen.getByRole('button', { name: /^Like\s?1$/ })
    const comment = screen.getByRole('button', { name: /^Comment\s?3$/ })
    expect(like).toHaveTextContent('1')
    expect(comment).toHaveTextContent('3')
  })

  it('shortens large like counts', () => {
    renderCard({ total_likes: 2500, total_comments: 0 })

    expect(screen.getByRole('button', { name: /^Like\s?2\.5K$/ })).toHaveTextContent('2.5K')
  })

  it('tells assistive technology whether the post is liked', () => {
    renderCard({ total_likes: 0, total_comments: 0 })
    expect(screen.getByRole('button', { name: 'Like' })).toHaveAttribute('aria-pressed', 'false')

    cleanup()
    likeStatus.liked = true
    renderCard({ total_likes: 1, total_comments: 0 })
    expect(screen.getByRole('button', { name: /^Like\s?1$/ })).toHaveAttribute('aria-pressed', 'true')
  })
})
