import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../App', async () => {
  const { createContext } = await import('react')
  return { UserContext: createContext({ userAuth: { access_token: null, username: 'reader' } }) }
})

const emptyFeed = { data: { blogs: [] }, isLoading: false, isError: false, hasNextPage: false }

vi.mock('../hooks/queries', () => ({
  useLikeStatus: () => ({ data: false }),
  usePollVoteStatus: () => ({ data: null }),
  useLatestBlogs: () => emptyFeed,
  useCategoryBlogs: () => emptyFeed,
  useFollowingFeed: () => emptyFeed,
  useTrendingBlogs: () => ({ data: [], isLoading: false }),
  useBatchFollowStatus: () => ({ data: {} }),
}))

vi.mock('../hooks/mutations', () => ({
  useLikeBlog: () => ({ mutate: vi.fn(), isPending: false }),
  useVotePoll: () => ({ mutate: vi.fn(), isPending: false }),
}))

vi.mock('../common/api', () => ({
  default: {
    post: vi.fn().mockResolvedValue({
      data: { users: [{ _id: 'u1', personal_info: { username: 'ada', fullname: 'Ada Lovelace', profile_img: '' } }] },
    }),
    get: vi.fn(),
  },
}))

vi.mock('./post-menu.component', () => ({ default: () => null }))
vi.mock('./comment-field.component', () => ({ default: () => null }))
vi.mock('./save-modal.component', () => ({ default: () => null }))
vi.mock('./poll-voters-modal.component', () => ({ default: () => null }))
vi.mock('./follow-button.component', () => ({ default: () => null }))
vi.mock('./text-post-composer.component', () => ({ default: () => null }))

import BlogPostCard from './blog-post.component'
import RightSidebar from './right-sidebar.component'
import WhoToFollow from './who-to-follow.component'
import HomePage from '../pages/home.page'

beforeAll(() => {
  window.matchMedia = () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })
  window.ResizeObserver ??= class {
    observe() {}
    disconnect() {}
  }
  window.scrollTo = () => {}
})

afterEach(cleanup)

const renderInApp = (ui) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  )

const article = {
  _id: 'id-1',
  blog_id: 'blog-1',
  title: 'A post about headings',
  des: 'Short description',
  banner: '',
  tags: [],
  publishedAt: '2026-10-28T12:00:00.000Z',
  readTime: 2,
  activity: { total_likes: 0, total_comments: 0 },
}

const author = { fullname: 'Ada Lovelace', username: 'ada', profile_img: '' }

describe('headings on the home feed', () => {
  it('makes each article card title an h2, with the same class so it looks the same', () => {
    renderInApp(<BlogPostCard content={article} author={author} />)

    const title = screen.getByRole('heading', { level: 2, name: 'A post about headings' })
    expect(title).toHaveClass('feed-card__title')
  })

  it('gives the home page one visually hidden h1', () => {
    renderInApp(<HomePage />)

    const h1 = screen.getAllByRole('heading', { level: 1 })
    expect(h1).toHaveLength(1)
    expect(h1[0]).toHaveTextContent('Home')
    expect(h1[0]).toHaveClass('sr-only')
  })

  it('makes the "Trending Now" sidebar title an h2', () => {
    renderInApp(<RightSidebar onTrendingClick={() => {}} />)

    expect(screen.getByRole('heading', { level: 2, name: /Trending Now/ })).toHaveClass('home-sidebar__title')
  })

  it('makes the "Who to follow" sidebar title an h2', async () => {
    renderInApp(<WhoToFollow />)

    expect(await screen.findByRole('heading', { level: 2, name: 'Who to follow' })).toHaveClass('home-sidebar__title')
  })
})
