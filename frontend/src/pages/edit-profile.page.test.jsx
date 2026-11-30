import { cleanup, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import userEvent from '@testing-library/user-event'

vi.mock('../App', async () => {
  const { createContext } = await import('react')
  return {
    UserContext: createContext({
      userAuth: { username: 'ada', access_token: 'token' },
      setUserAuth: () => {},
    }),
  }
})

const post = vi.hoisted(() => vi.fn())
vi.mock('../common/api', () => ({ default: { post } }))
vi.mock('../common/aws', () => ({ uploadImage: vi.fn() }))
vi.mock('./profile.page', () => ({
  profileDataStructure: {
    personal_info: { fullname: '', username: '', profile_img: '', bio: '' },
    account_info: {},
    social_links: {},
    joinedAt: '',
  },
}))

import EditProfile from './edit-profile.page'

const profileWithBio = (bio) => ({
  personal_info: {
    fullname: 'Ada Lovelace',
    username: 'ada',
    email: 'ada@example.com',
    profile_img: '',
    bio,
  },
  social_links: {},
})

const renderPage = (bio) => {
  post.mockResolvedValue({ data: profileWithBio(bio) })
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <EditProfile />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => post.mockReset())
afterEach(cleanup)

describe('Edit Profile bio counter', () => {
  it('counts the bio that is already saved', async () => {
    renderPage('x'.repeat(40))

    expect(await screen.findByText('110 characters left')).toBeInTheDocument()
  })

  it('shows the full limit for an empty bio', async () => {
    renderPage('')

    expect(await screen.findByText('150 characters left')).toBeInTheDocument()
  })

  it('uses the singular when one character is left', async () => {
    renderPage('x'.repeat(149))

    expect(await screen.findByText('1 character left')).toBeInTheDocument()
  })

  it('keeps counting as you type', async () => {
    renderPage('x'.repeat(40))
    const bio = await screen.findByPlaceholderText('Bio')

    await userEvent.type(bio, 'abc')

    expect(screen.getByText('107 characters left')).toBeInTheDocument()
  })
})
