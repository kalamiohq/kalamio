import { useContext } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App, { ThemeContext } from './App'

vi.mock('./pages/home.page', () => {
  const MockHomePage = () => {
    const { theme, resolvedTheme, setTheme } = useContext(ThemeContext)
    return (
      <div>
        <span data-testid="theme">{theme}</span>
        <span data-testid="resolved-theme">{resolvedTheme}</span>
        <button type="button" onClick={() => setTheme('system')}>
          Use System
        </button>
      </div>
    )
  }
  return { default: MockHomePage }
})

const mockMatchMedia = (initialMatches) => {
  let matches = initialMatches
  const listeners = new Set()
  const mql = {
    get matches() {
      return matches
    },
    media: '(prefers-color-scheme: light)',
    addEventListener: vi.fn((event, cb) => {
      if (event === 'change') listeners.add(cb)
    }),
    removeEventListener: vi.fn((event, cb) => {
      if (event === 'change') listeners.delete(cb)
    }),
  }
  window.matchMedia = vi.fn(() => mql)
  return {
    setMatches: (nextMatches) => {
      matches = nextMatches
    },
  }
}

describe('App theme synchronization', () => {
  const originalMatchMedia = window.matchMedia
  const originalStartViewTransition = document.startViewTransition

  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove())
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
    if (originalStartViewTransition === undefined) {
      delete document.startViewTransition
    } else {
      document.startViewTransition = originalStartViewTransition
    }
  })

  it('refreshes resolvedTheme immediately when switching from explicit dark to system after OS changes to light', async () => {
    const user = userEvent.setup()
    localStorage.setItem('theme', 'dark')
    const media = mockMatchMedia(false)
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    )

    expect(await screen.findByTestId('theme')).toHaveTextContent('dark')
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('dark')
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)

    // OS changes to light while explicit dark override is active (no system listener yet).
    media.setMatches(true)

    await user.click(screen.getByRole('button', { name: 'Use System' }))

    expect(screen.getByTestId('theme')).toHaveTextContent('system')
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

  })

  it('uses View Transitions API when supported and reduced motion is disabled', async () => {
    const user = userEvent.setup()
    localStorage.setItem('theme', 'dark')

    window.matchMedia = vi.fn((query) => ({
      matches: query === '(prefers-color-scheme: light)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    document.startViewTransition = vi.fn((callback) => {
      callback()
      return { finished: Promise.resolve() }
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    )

    await user.click(await screen.findByRole('button', { name: 'Use System' }))

    expect(document.startViewTransition).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('theme')).toHaveTextContent('system')
  })

  it('does not use View Transitions API when reduced motion is enabled', async () => {
    const user = userEvent.setup()
    localStorage.setItem('theme', 'dark')

    window.matchMedia = vi.fn((query) => ({
      matches:
        query === '(prefers-color-scheme: light)' ||
        query === '(prefers-reduced-motion: reduce)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    document.startViewTransition = vi.fn()

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    )

    await user.click(await screen.findByRole('button', { name: 'Use System' }))

    expect(document.startViewTransition).not.toHaveBeenCalled()
    expect(screen.getByTestId('theme')).toHaveTextContent('system')
  })

  it('updates the theme immediately when View Transitions API is unavailable', async () => {
    const user = userEvent.setup()
    localStorage.setItem('theme', 'dark')

    window.matchMedia = vi.fn((query) => ({
      matches: query === '(prefers-color-scheme: light)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))

    delete document.startViewTransition

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </QueryClientProvider>
    )

    await user.click(await screen.findByRole('button', { name: 'Use System' }))

    expect(screen.getByTestId('theme')).toHaveTextContent('system')
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('light')
  })

})
