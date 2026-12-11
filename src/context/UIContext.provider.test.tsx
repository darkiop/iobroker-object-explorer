import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, act } from '@testing-library/react'
import {
  UIContextProvider,
  useAppSettingsContext,
  getDefaultAppSettings,
  type AppSettings,
} from './UIContext'

describe('UIContextProvider — font-size stamp', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    document.documentElement.removeAttribute('data-table-fontsize')
    document.documentElement.removeAttribute('data-tree-fontsize')
  })

  it('stamps the font-size settings on <html> and updates on change', () => {
    let setFont: ((next: AppSettings) => void) | null = null

    function Probe() {
      const { appSettings, persistSettings } = useAppSettingsContext()
      setFont = persistSettings
      return <span>{appSettings.tableFontSize}</span>
    }

    render(
      <UIContextProvider>
        <Probe />
      </UIContextProvider>
    )

    // Initial defaults must be stamped immediately.
    expect(document.documentElement.getAttribute('data-table-fontsize')).toBe('normal')
    expect(document.documentElement.getAttribute('data-tree-fontsize')).toBe('normal')

    // Changing settings must update both attributes.
    act(() => {
      setFont!({ ...getDefaultAppSettings(), tableFontSize: 'xl', treeFontSize: 'large' })
    })
    expect(document.documentElement.getAttribute('data-table-fontsize')).toBe('xl')
    expect(document.documentElement.getAttribute('data-tree-fontsize')).toBe('large')
  })
})
