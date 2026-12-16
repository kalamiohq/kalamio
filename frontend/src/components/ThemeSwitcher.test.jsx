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

  it('offers System, Light, and Dark in menu variant and restores trigger focus on selection', async () => {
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
    const updatedTrigger = screen.getByRole('button', { name: 'Theme: Light' })
    expect(updatedTrigger).toHaveFocus()
  })

  it('moves focus into the menu, supports ArrowUp/ArrowDown selection, and returns focus on Escape', async () => {
    const user = userEvent.setup()
    const onSetTheme = vi.fn()
    renderWithTheme(<ThemeSwitcher />, 'dark', onSetTheme)

    const trigger = screen.getByRole('button', { name: 'Theme: Dark' })
    trigger.focus()
    await user.keyboard('{Enter}')

    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitemradio', { name: 'System' })).toHaveFocus()

    await user.keyboard('{ArrowUp}')
    expect(screen.getByRole('menuitemradio', { name: 'Dark' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()

    await user.keyboard('{Enter}')
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitemradio', { name: 'Light' })).toHaveFocus()

    await user.keyboard('{Enter}')
    expect(onSetTheme).toHaveBeenCalledWith('light')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Theme: Light' })).toHaveFocus()
  })

  it('does not redirect focus to trigger on outside pointer click', async () => {
    const user = userEvent.setup()
    renderWithTheme(
      <div>
        <ThemeSwitcher />
        <button type="button">Outside</button>
      </div>,
      'system'
    )

    await user.click(screen.getByRole('button', { name: 'Theme: System' }))
    expect(screen.getByRole('menu')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Outside' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Theme: System' })).not.toHaveFocus()
  })

  it('supports arrow-key navigation, roving tabIndex, and Space activation in segmented variant', async () => {
    const user = userEvent.setup()
    const onSetTheme = vi.fn()
    renderWithTheme(<ThemeSwitcher variant="segmented" />, 'system', onSetTheme)

    const systemRadio = screen.getByRole('radio', { name: 'System' })
    const lightRadio = screen.getByRole('radio', { name: 'Light' })
    const darkRadio = screen.getByRole('radio', { name: 'Dark' })

    expect(systemRadio).toHaveAttribute('tabindex', '0')
    expect(lightRadio).toHaveAttribute('tabindex', '-1')
    expect(darkRadio).toHaveAttribute('tabindex', '-1')

    systemRadio.focus()
    await user.keyboard('{ArrowRight}')

    expect(onSetTheme).toHaveBeenCalledWith('light')
    expect(lightRadio).toHaveFocus()
    expect(lightRadio).toHaveAttribute('aria-checked', 'true')
    expect(lightRadio).toHaveAttribute('tabindex', '0')
    expect(systemRadio).toHaveAttribute('tabindex', '-1')

    await user.keyboard('{ArrowLeft}')
    expect(onSetTheme).toHaveBeenCalledWith('system')
    expect(systemRadio).toHaveFocus()

    darkRadio.focus()
    await user.keyboard(' ')
    expect(onSetTheme).toHaveBeenCalledWith('dark')
    expect(darkRadio).toHaveAttribute('aria-checked', 'true')
  })
})
