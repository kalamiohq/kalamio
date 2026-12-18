import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  applyTheme,
  getSavedTheme,
  getSystemTheme,
  normalizeTheme,
  resolveTheme,
  saveTheme,
  subscribeToSystemTheme,
  THEME_COLORS,
} from './theme'

const themeColor = () =>
  document.head.querySelector('meta[name="theme-color"]')?.getAttribute('content')

const mockMatchMedia = (matches) => {
  const listeners = new Set()
  const mql = {
    matches,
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
    mql,
    trigger: (nextMatches) => {
      mql.matches = nextMatches
      listeners.forEach((cb) => cb({ matches: nextMatches, media: mql.media }))
    },
  }
}

describe('applyTheme', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove())
    localStorage.clear()
    window.matchMedia = originalMatchMedia
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
  })

  it('sets data-theme="light" and the light browser-bar colour', () => {
    applyTheme('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(themeColor()).toBe('#FCFCFA')
  })

  it('removes data-theme for dark and uses the dark browser-bar colour', () => {
    document.documentElement.setAttribute('data-theme', 'light')
    applyTheme('dark')
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(themeColor()).toBe('#1F1F1E')
  })

  it('updates the existing meta tag instead of adding another', () => {
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'theme-color')
    meta.setAttribute('content', '#1F1F1E')
    document.head.appendChild(meta)

    applyTheme('light')
    applyTheme('dark')
    applyTheme('light')

    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
    expect(meta.getAttribute('content')).toBe(THEME_COLORS.light)
  })

  it('creates the meta tag when it is missing', () => {
    applyTheme('dark')
    expect(document.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
    expect(themeColor()).toBe('#1F1F1E')
  })

  it('treats any non-light value as dark when matchMedia is unavailable', () => {
    applyTheme('light')
    applyTheme(undefined)
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(themeColor()).toBe('#1F1F1E')
  })

  it('follows prefers-color-scheme when theme is system', () => {
    mockMatchMedia(true)
    applyTheme('system')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(themeColor()).toBe('#FCFCFA')

    mockMatchMedia(false)
    applyTheme('system')
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(themeColor()).toBe('#1F1F1E')
  })
})

describe('theme preferences and system subscription', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove())
    localStorage.clear()
    window.matchMedia = originalMatchMedia
  })

  afterEach(() => {
    window.matchMedia = originalMatchMedia
  })

  it('defaults to system when nothing or an invalid value is saved', () => {
    expect(getSavedTheme()).toBe('system')
    localStorage.setItem('theme', 'sepia')
    expect(getSavedTheme()).toBe('system')
    expect(normalizeTheme('light')).toBe('light')
    expect(normalizeTheme('dark')).toBe('dark')
    expect(normalizeTheme('system')).toBe('system')
  })

  it('saves and applies the selected theme under localStorage.theme', () => {
    mockMatchMedia(true)
    expect(saveTheme('dark')).toBe('dark')
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)

    expect(saveTheme('system')).toBe('system')
    expect(localStorage.getItem('theme')).toBe('system')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
  })

  it('resolves system theme from matchMedia and falls back to dark', () => {
    expect(getSystemTheme()).toBe('dark')
    mockMatchMedia(true)
    expect(getSystemTheme()).toBe('light')
    expect(resolveTheme('system')).toBe('light')
    expect(resolveTheme('dark')).toBe('dark')
  })

  it('notifies subscribers when prefers-color-scheme changes and unsubscribes cleanly', () => {
    const { mql, trigger } = mockMatchMedia(false)
    const onChange = vi.fn()
    const unsubscribe = subscribeToSystemTheme(onChange)

    trigger(true)
    expect(onChange).toHaveBeenCalledWith('light')

    trigger(false)
    expect(onChange).toHaveBeenCalledWith('dark')

    unsubscribe()
    expect(mql.removeEventListener).toHaveBeenCalledTimes(1)
    trigger(true)
    expect(onChange).toHaveBeenCalledTimes(2)
  })
})
