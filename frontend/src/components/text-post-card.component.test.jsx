import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../App', async () => {
  const { createContext } = await import('react')
  return {
    UserContext: createContext({
      userAuth: { access_token: 'token-1', username: 'reader' },
    }),
  }
})

vi.mock('../common/api', () => ({
  default: { post: vi.fn(), get: vi.fn() },
}))

vi.mock('react-hot-toast', () => ({
  default: { error: vi.fn(), success: vi.fn() },
}))

vi.mock('./post-menu.component', () => ({ default: () => null }))
vi.mock('./comment-field.component', () => ({ default: () => null }))
vi.mock('./save-modal.component', () => ({ default: () => null }))
vi.mock('./poll-voters-modal.component', () => ({ default: () => null }))

import api from '../common/api'
import toast from 'react-hot-toast'
import { queryKeys } from '../common/queryKeys'
import TextPostCard from './text-post-card.component'

const author = { fullname: 'Ada Lovelace', username: 'ada', profile_img: '' }

const makePost = (poll) => ({
  _id: 'post-1',
  blog_id: 'tp-poll-1',
  text_content: 'Pick a language',
  images: [],
  publishedAt: '2026-12-30T10:00:00.000Z',
  activity: { total_likes: 0, total_comments: 0 },
  poll,
})

const makeClient = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  client.setQueryData(queryKeys.polls.voteStatus('tp-poll-1'), {
    hasVoted: false,
    option_index: null,
  })
  return client
}

const renderCard = (client, poll) =>
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <TextPostCard content={makePost(poll)} author={author} />
      </MemoryRouter>
    </QueryClientProvider>,
  )

describe('TextPostCard poll state', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(cleanup)

  it('applies the server poll tally from the axios vote response', async () => {
    const client = makeClient()
    const initialPoll = {
      question: 'Best language?',
      options: [
        { text: 'Java', votes: 1 },
        { text: 'Python', votes: 2 },
      ],
      total_votes: 3,
    }
    const serverPoll = {
      question: 'Best language?',
      options: [
        { text: 'Java', votes: 4 },
        { text: 'Python', votes: 2 },
      ],
      total_votes: 6,
    }

    let voted = false
    api.post.mockImplementation((url) => {
      if (url === '/vote-poll') {
        voted = true
        return Promise.resolve({ data: { poll: serverPoll, voted_option: 0 } })
      }
      if (url === '/check-poll-vote') {
        return Promise.resolve({
          data: voted ? { hasVoted: true, option_index: 0 } : { hasVoted: false, option_index: null },
        })
      }
      return Promise.resolve({ data: {} })
    })

    renderCard(client, initialPoll)

    fireEvent.click(screen.getByRole('button', { name: 'Vote for Java' }))

    await waitFor(() => {
      expect(screen.getByText('6 votes')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /Java, 67%, your vote/ })).toBeInTheDocument()
  })

  it('syncs poll counts when content.poll updates from a parent refetch', () => {
    const client = makeClient()
    const initialPoll = {
      question: 'Best language?',
      options: [
        { text: 'Java', votes: 1 },
        { text: 'Python', votes: 1 },
      ],
      total_votes: 2,
    }
    const updatedPoll = {
      question: 'Best language?',
      options: [
        { text: 'Java', votes: 5 },
        { text: 'Python', votes: 3 },
      ],
      total_votes: 8,
    }

    const { rerender } = renderCard(client, initialPoll)
    expect(screen.getByText('2 votes')).toBeInTheDocument()

    rerender(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <TextPostCard content={makePost(updatedPoll)} author={author} />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(screen.getByText('8 votes')).toBeInTheDocument()
  })

  it('rolls back to the initial poll and unlocks voting if the request fails', async () => {
    const client = makeClient()
    const initialPoll = {
      question: 'Best language?',
      options: [
        { text: 'Java', votes: 1 },
        { text: 'Python', votes: 1 },
      ],
      total_votes: 2,
    }

    api.post.mockImplementation((url) => {
      if (url === '/vote-poll') return Promise.reject(new Error('network error'))
      if (url === '/check-poll-vote') {
        return Promise.resolve({ data: { hasVoted: false, option_index: null } })
      }
      return Promise.resolve({ data: {} })
    })

    renderCard(client, initialPoll)

    fireEvent.click(screen.getByRole('button', { name: 'Vote for Java' }))

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Vote failed')
    })

    expect(screen.getByText('2 votes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vote for Java' })).not.toBeDisabled()
  })
})
