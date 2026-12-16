import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeContext } from '../App'
import ThemeSwitcher from './ThemeSwitcher'

const renderWithTheme = (ui, initialTheme = 'system', onSetTheme = vi.fn()) => {
  const Wrapper = () => {
    const [theme, setThemeState] = useState(initialTheme)
    const setTheme = (next) => {
      onSetTheme(next)
      setThemeState(next)
    }
    return (
      <ThemeContext.Provider value={{ theme, resolvedTheme: theme === 'light' ? 'light' : 'dark', setTheme }}>
        {ui}
      </ThemeContext.Provider>
    )
  }
  return render(<Wrapper />)
}

describe('ThemeSwitcher', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('offers System, Light, and Dark in menu variant and updates selection', async () => {
    const user = userEvent.setup()
    const onSetTheme = vi.fn()
    renderWithTheme(<ThemeSwitcher />, 'system', onSetTheme)

    const trigger = screen.getByRole('button', { name: 'Theme: System' })
    await user.click(trigger)

    expect(screen.getByRole('menuitemradio', { name: 'System' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('menuitemradio', { name: 'Light' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'false')

    await user.click(screen.getByRole('menuitemradio', { name: 'Light' }))

    expect(onSetTheme).toHaveBeenCalledWith('light')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Theme: Light' })).toBeInTheDocument()
  })

  it('closes the menu on Escape', async () => {
    const user = userEvent.setup()
    renderWithTheme(<ThemeSwitcher />, 'dark')

    await user.click(screen.getByRole('button', { name: 'Theme: Dark' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('renders a 3-choice radiogroup in segmented variant', async () => {
    const user = userEvent.setup()
    const onSetTheme = vi.fn()
    renderWithTheme(<ThemeSwitcher variant="segmented" />, 'system', onSetTheme)

    expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'false')

    await user.click(screen.getByRole('radio', { name: 'Dark' }))

    expect(onSetTheme).toHaveBeenCalledWith('dark')
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveAttribute('aria-checked', 'true')
  })
})
