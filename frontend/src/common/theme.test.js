import { describe, it, expect, beforeEach } from 'vitest'
import { applyTheme, THEME_COLORS } from './theme'

const themeColor = () =>
  document.head.querySelector('meta[name="theme-color"]')?.getAttribute('content')

describe('applyTheme', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('data-theme')
    document.head.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove())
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

  it('treats any non-light value as dark', () => {
    applyTheme('light')
    applyTheme(undefined)
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false)
    expect(themeColor()).toBe('#1F1F1E')
  })
})
