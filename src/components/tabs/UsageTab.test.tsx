import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { ToastProvider } from '../../context/ToastContext'
import UsageTab from './UsageTab'
import type { ScriptUsage, CustomUsage } from '../../api/iobroker'

afterEach(() => cleanup())

function renderTab(props: Partial<Parameters<typeof UsageTab>[0]> = {}) {
  const defaults: Parameters<typeof UsageTab>[0] = {
    language: 'en',
    adminBaseUrl: 'http://localhost:8081',
    scriptUsages: undefined,
    scriptsFetching: false,
    refetchScripts: () => {},
    aliasUsages: [],
    customUsages: [],
    onNavigateToAlias: () => {},
  }
  return render(<ToastProvider><UsageTab {...defaults} {...props} /></ToastProvider>)
}

describe('UsageTab — alias references', () => {
  it('empty aliasUsages → shows empty state', () => {
    renderTab({ aliasUsages: [] })
    expect(screen.getByText('No alias points to this datapoint.')).toBeDefined()
  })

  it('non-empty aliasUsages → lists each alias id', () => {
    renderTab({ aliasUsages: ['alias.0.a', 'alias.0.b'] })
    expect(screen.getByText('alias.0.a')).toBeDefined()
    expect(screen.getByText('alias.0.b')).toBeDefined()
  })

  it('clicking an alias id calls onNavigateToAlias with that id', () => {
    const onNavigateToAlias = vi.fn()
    renderTab({ aliasUsages: ['alias.0.a'], onNavigateToAlias })
    fireEvent.click(screen.getByText('alias.0.a'))
    expect(onNavigateToAlias).toHaveBeenCalledWith('alias.0.a')
  })
})

describe('UsageTab — custom references', () => {
  it('empty customUsages → shows empty state', () => {
    renderTab({ customUsages: [] })
    expect(screen.getByText('No object references this ID in its custom settings.')).toBeDefined()
  })

  it('non-empty customUsages → lists object id, name, and instance keys', () => {
    const customUsages: CustomUsage[] = [
      { objectId: 'sql.0.overview', name: 'Overview', instances: ['sql.0', 'history.0'] },
    ]
    renderTab({ customUsages })
    expect(screen.getByText('Overview')).toBeDefined()
    expect(screen.getByText('sql.0.overview')).toBeDefined()
    expect(screen.getByText('sql.0, history.0')).toBeDefined()
  })
})

describe('UsageTab — scripts', () => {
  it('scriptsFetching with no data yet → shows searching indicator', () => {
    renderTab({ scriptUsages: undefined, scriptsFetching: true })
    expect(screen.getByText('Searching scripts…')).toBeDefined()
  })

  it('empty scriptUsages array → shows empty state', () => {
    renderTab({ scriptUsages: [] })
    expect(screen.getByText('No scripts found that reference this ID.')).toBeDefined()
  })

  it('non-empty scriptUsages → lists each script', () => {
    const scriptUsages: ScriptUsage[] = [
      { scriptId: 'script.js.common.myScript', scriptName: 'My Script', enabled: true, engineType: 'Javascript/js' },
    ]
    renderTab({ scriptUsages })
    expect(screen.getByText('My Script')).toBeDefined()
    expect(screen.getByText('script.js.common.myScript')).toBeDefined()
  })
})

describe('UsageTab — limitation note', () => {
  it('always shows the VIS/Node-RED/Blockly limitation note', () => {
    renderTab()
    expect(screen.getByText(/Not covered: VIS views, Node-RED flows, Blockly/)).toBeDefined()
  })
})
