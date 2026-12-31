import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import toast from 'react-hot-toast'
import { API } from '../test/msw/handlers'
import { server } from '../test/msw/server'

vi.mock('../App', async () => {
  const { createContext } = await import('react')
  return { UserContext: createContext({}) }
})

vi.mock('./post-menu.component', () => ({ default: () => null }))
vi.mock('./comment-field.component', () => ({ default: () => null }))
vi.mock('./save-modal.component', () => ({ default: () => null }))
vi.mock('./poll-voters-modal.component', () => ({ default: () => null }))

import { UserContext } from '../App'
import TextPostCard from './text-post-card.component'

const author = { fullname: 'Ada Lovelace', username: 'ada', profile_img: '' }

const makeContent = (poll) => ({
  _id: 'post-id-1',
  blog_id: 'poll-post-1',
  text_content: 'Which runtime do you prefer?',
  images: [],
  poll,
  publishedAt: '2026-10-28T12:00:00.000Z',
  activity: { total_likes: 0, total_comments: 0 },
  author: { _id: 'author-1' },
})

const makeClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

const makeTree = (content, client) => (
  <QueryClientProvider client={client}>
    <UserContext.Provider
      value={{
        userAuth: { access_token: 'test-token', username: 'reader' },
        setUserAuth: () => {},
      }}
    >
      <MemoryRouter>
        <TextPostCard content={content} author={author} />
      </MemoryRouter>
    </UserContext.Provider>
  </QueryClientProvider>
)

const renderCard = (content, client = makeClient()) => {
  const result = render(makeTree(content, client))
  return {
    ...result,
    rerenderContent: (nextContent) => result.rerender(makeTree(nextContent, client)),
  }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TextPostCard poll state', () => {
  it('applies response.data.poll from the /vote-poll response after voting', async () => {
    const user = userEvent.setup()
    let hasVoted = false

    server.use(
      http.post(`${API}/check-poll-vote`, () =>
        HttpResponse.json({ hasVoted, option_index: hasVoted ? 0 : null }),
      ),
      http.post(`${API}/vote-poll`, () => {
        hasVoted = true
        // Server tally includes another concurrent vote (3 vs 2 instead of optimistic 2 vs 1).
        return HttpResponse.json({
          poll: {
            question: 'Favorite language?',
            options: [
              { text: 'JavaScript', votes: 3 },
              { text: 'Python', votes: 2 },
            ],
            total_votes: 5,
          },
          voted_option: 0,
        })
      }),
    )

    renderCard(
      makeContent({
        question: 'Favorite language?',
        options: [
          { text: 'JavaScript', votes: 1 },
          { text: 'Python', votes: 1 },
        ],
        total_votes: 2,
      }),
    )

    expect(screen.getByText('2 votes')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Vote for JavaScript' }))

    await waitFor(() => expect(screen.getByText('5 votes')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'JavaScript, 60%, your vote' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Python, 40%' })).toBeInTheDocument()
  })

  it('syncs local poll state when content.poll updates from props', async () => {
    server.use(
      http.post(`${API}/check-poll-vote`, () =>
        HttpResponse.json({ hasVoted: true, option_index: 1 }),
      ),
    )

    const { rerenderContent } = renderCard(
      makeContent({
        question: 'Favorite language?',
        options: [
          { text: 'JavaScript', votes: 1 },
          { text: 'Python', votes: 1 },
        ],
        total_votes: 2,
      }),
    )

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Python, 50%, your vote' })).toBeInTheDocument(),
    )
    expect(screen.getByText('2 votes')).toBeInTheDocument()

    rerenderContent(
      makeContent({
        question: 'Favorite language?',
        options: [
          { text: 'JavaScript', votes: 4 },
          { text: 'Python', votes: 1 },
        ],
        total_votes: 5,
      }),
    )

    await waitFor(() => expect(screen.getByText('5 votes')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'JavaScript, 80%' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Python, 20%, your vote' })).toBeInTheDocument()
  })

  it('reverts to initialPoll when /vote-poll fails', async () => {
    const user = userEvent.setup()
    const errorSpy = vi.spyOn(toast, 'error').mockReturnValue('vote-error')

    server.use(
      http.post(`${API}/check-poll-vote`, () =>
        HttpResponse.json({ hasVoted: false, option_index: null }),
      ),
      http.post(`${API}/vote-poll`, () =>
        HttpResponse.json({ error: 'Vote rejected' }, { status: 400 }),
      ),
    )

    renderCard(
      makeContent({
        question: 'Favorite language?',
        options: [
          { text: 'JavaScript', votes: 1 },
          { text: 'Python', votes: 1 },
        ],
        total_votes: 2,
      }),
    )

    await user.click(screen.getByRole('button', { name: 'Vote for JavaScript' }))

    await waitFor(() => expect(errorSpy).toHaveBeenCalledWith('Vote failed'))
    expect(screen.getByText('2 votes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vote for JavaScript' })).toBeEnabled()
  })
})
