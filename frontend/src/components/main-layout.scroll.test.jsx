import { cleanup, render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MainLayout from './main-layout.component'

vi.mock('../App', async () => {
  const { createContext } = await import('react')
  return {
    ThemeContext: createContext({}),
    UserContext: createContext({ userAuth: {}, setUserAuth: () => {} }),
  }
})

vi.mock('./left-sidebar.component', () => ({ default: () => null }))
vi.mock('./mobile-top-bar.component', () => ({
  default: () => <header className="mobile-top-bar" />,
}))
vi.mock('./bottom-tab-bar.component', () => ({ default: () => null }))
vi.mock('./user-navigation.component', () => ({ default: () => null }))
vi.mock('./Avatar', () => ({ default: () => null }))

const setViewport = ({ width = 375, height = 800, scrollHeight = 2000 } = {}) => {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true })
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true, writable: true })
  Object.defineProperty(document.documentElement, 'scrollHeight', {
    value: scrollHeight,
    configurable: true,
    writable: true,
  })
}

let rafQueue = []

const scrollToY = (y) => {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true, writable: true })
  window.dispatchEvent(new Event('scroll'))
  while (rafQueue.length) {
    rafQueue.shift()(0)
  }
}

const renderLayout = () =>
  render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route element={<MainLayout />}>
          <Route
            index
            element={
              <div className="feed-sticky-header">
                <div className="composer-prompt" style={{ marginTop: '0px', marginBottom: '0px' }} />
                <div className="category-tabs" />
              </div>
            }
          />
        </Route>
      </Routes>
    </MemoryRouter>,
  )

describe('MainLayout scroll behavior', () => {
  beforeEach(() => {
    rafQueue = []
    setViewport()
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true })
    document.body.className = ''
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    document.body.className = ''
  })

  it('reveals the mobile top bar and topic tabs on scroll up without touch events, at scroll speed past 10px', () => {
    const { container } = renderLayout()
    const topBar = container.querySelector('.mobile-top-bar')
    const tabs = container.querySelector('.category-tabs')

    // Scroll down to hide both bars completely (maxOffset = 112)
    scrollToY(200)
    expect(topBar.style.transform).toBe('translateY(-112px)')
    expect(tabs.style.transform).toBe('translateY(-112px)')
    expect(document.body).toHaveClass('scroll-down')

    // Small scroll up under the 10px threshold keeps them hidden
    scrollToY(192)
    expect(topBar.style.transform).toBe('translateY(-112px)')
    expect(tabs.style.transform).toBe('translateY(-112px)')

    // Quick flick up (no touchstart/touchend): moves at scroll speed rather than 3px/frame
    // Total scroll up = 8 + 42 = 50px; 40px past the 10px threshold -> 112 - 40 = 72px
    scrollToY(150)
    expect(topBar.style.transform).toBe('translateY(-72px)')
    expect(tabs.style.transform).toBe('translateY(-72px)')

    // Continue scrolling up to reveal fully
    scrollToY(70)
    expect(topBar.style.transform).toBe('')
    expect(tabs.style.transform).toBe('')
    expect(document.body).toHaveClass('scroll-up')
    expect(document.body).not.toHaveClass('scroll-down')
  })

  it('does not flicker during iPhone top-of-page overscroll bounce', () => {
    const { container } = renderLayout()
    const topBar = container.querySelector('.mobile-top-bar')

    // Hide the bar, then flick to the top and overshoot into negative scrollY
    scrollToY(200)
    expect(topBar.style.transform).toBe('translateY(-112px)')

    scrollToY(50)
    scrollToY(0)
    scrollToY(-30)
    scrollToY(-10)
    scrollToY(0)
    // Elastic rebound slightly past 5px should not hide/flicker the bar
    scrollToY(12)
    expect(topBar.style.transform).toBe('')
    scrollToY(2)
    scrollToY(0)
    expect(topBar.style.transform).toBe('')

    // Subsequent intentional scroll down hides the bar normally
    scrollToY(30)
    scrollToY(80)
    expect(topBar.style.transform).toBe('translateY(-80px)')
  })

  it('does not reveal the mobile bar during bottom-of-page overscroll bounce', () => {
    const { container } = renderLayout()
    const topBar = container.querySelector('.mobile-top-bar')

    scrollToY(1200)
    expect(topBar.style.transform).toBe('translateY(-112px)')

    // Overscroll past maxScroll (2000 - 800 = 1200) and rebound back to 1200
    scrollToY(1240)
    scrollToY(1200)
    expect(topBar.style.transform).toBe('translateY(-112px)')
  })

  it('keeps desktop scroll behavior unchanged', () => {
    setViewport({ width: 1280, height: 800, scrollHeight: 2000 })
    const { container } = renderLayout()
    const topBar = container.querySelector('.mobile-top-bar')
    const composer = container.querySelector('.composer-prompt')
    Object.defineProperty(composer, 'offsetHeight', { value: 60, configurable: true })

    scrollToY(80)
    expect(topBar.style.transform).toBe('')
    expect(document.body).toHaveClass('scroll-down')

    scrollToY(20)
    expect(topBar.style.transform).toBe('')
    expect(document.body).toHaveClass('scroll-up')
    expect(document.body).not.toHaveClass('scroll-down')
  })

  it('ignores height-only resize events during scroll, but resets when width changes', () => {
    const { container } = renderLayout()
    const topBar = container.querySelector('.mobile-top-bar')

    scrollToY(200)
    expect(topBar.style.transform).toBe('translateY(-112px)')

    // Simulate mobile browser toolbar hiding/showing (height changes, width unchanged)
    setViewport({ width: 375, height: 860, scrollHeight: 2000 })
    window.dispatchEvent(new Event('resize'))
    expect(topBar.style.transform).toBe('translateY(-112px)')

    // Actual orientation / viewport width change resets the bar
    setViewport({ width: 768, height: 860, scrollHeight: 2000 })
    window.dispatchEvent(new Event('resize'))
    expect(topBar.style.transform).toBe('')
  })

  it('re-baselines lastScrollY on height-only resize at the bottom so the bar does not falsely reveal', () => {
    const { container } = renderLayout()
    const topBar = container.querySelector('.mobile-top-bar')

    // Scroll to the bottom (maxScroll = 2000 - 800 = 1200)
    scrollToY(1200)
    expect(topBar.style.transform).toBe('translateY(-112px)')

    // Viewport grows (e.g. mobile toolbar hides), lowering maxScroll to 1140
    setViewport({ width: 375, height: 860, scrollHeight: 2000 })
    window.dispatchEvent(new Event('resize'))

    // Browser clamps scrollY to 1140; this must not look like an upward scroll
    scrollToY(1140)
    expect(topBar.style.transform).toBe('translateY(-112px)')
  })
})
