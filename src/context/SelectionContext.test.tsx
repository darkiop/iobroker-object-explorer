import { describe, it, expect, afterEach } from 'vitest'
import { renderHook, act, render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import React from 'react'
import { SelectionContextProvider, useSelectionContext } from './SelectionContext'
import { UIContextProvider, useAppSettingsContext } from './UIContext'

// vitest.config.ts does not set `globals: true`, so RTL's auto-cleanup-on-afterEach
// never registers — without this, each render()-based test stacks on the previous one.
afterEach(() => {
  cleanup()
})

// SelectionContextProvider reads UIContext (to resolve editorSurface from
// AppSettings.editorAsModal), so it must be mounted inside UIContextProvider
// — same nesting App.tsx and every other test harness already use.
function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(UIContextProvider, null,
    React.createElement(SelectionContextProvider, null, children));
}

describe('SelectionContext — initial state', () => {
  it('all values start null/false/undefined', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    expect(result.current.selectedId).toBeNull()
    expect(result.current.historyModalId).toBeNull()
    expect(result.current.newDatapointInitialId).toBeNull()
    expect(result.current.aliasReplaceInitialStr).toBeNull()
    expect(result.current.autoAliasDeviceId).toBeNull()
    expect(result.current.enumManagerOpen).toBe(false)
    expect(result.current.editInitialTab).toBeUndefined()
    // Default AppSettings.editorAsModal is false, so the editor's surface
    // resolves to the drawer until the setting says otherwise.
    expect(result.current.editorSurface).toBe('drawer')
  })
})

describe('SelectionContext — state transitions', () => {
  it('setSelectedId updates selectedId', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => { result.current.setSelectedId('test.0.myState') })
    expect(result.current.selectedId).toBe('test.0.myState')
  })

  it('setSelectedId accepts null to clear', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => { result.current.setSelectedId('test.0.x') })
    act(() => { result.current.setSelectedId(null) })
    expect(result.current.selectedId).toBeNull()
  })

  it('setHistoryModalId updates historyModalId independently', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => {
      result.current.setSelectedId('test.0.x')
      result.current.setHistoryModalId('test.0.x')
    })
    expect(result.current.selectedId).toBe('test.0.x')
    expect(result.current.historyModalId).toBe('test.0.x')
  })

  it('setHistoryModalId null clears without affecting selectedId', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => {
      result.current.setSelectedId('test.0.x')
      result.current.setHistoryModalId('test.0.x')
    })
    act(() => { result.current.setHistoryModalId(null) })
    expect(result.current.historyModalId).toBeNull()
    expect(result.current.selectedId).toBe('test.0.x')
  })

  it('setEnumManagerOpen toggles correctly', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => { result.current.setEnumManagerOpen(true) })
    expect(result.current.enumManagerOpen).toBe(true)
    act(() => { result.current.setEnumManagerOpen(false) })
    expect(result.current.enumManagerOpen).toBe(false)
  })

  it('setEditInitialTab sets tab value', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => { result.current.setEditInitialTab('alias') })
    expect(result.current.editInitialTab).toBe('alias')
  })

  it('setAliasReplaceInitialStr updates correctly', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => { result.current.setAliasReplaceInitialStr('old.0.id') })
    expect(result.current.aliasReplaceInitialStr).toBe('old.0.id')
  })

  it('setAutoAliasDeviceId updates correctly', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => { result.current.setAutoAliasDeviceId('hm-rpc.0.ABC123') })
    expect(result.current.autoAliasDeviceId).toBe('hm-rpc.0.ABC123')
  })

  it('multiple independent state updates do not interfere', () => {
    const { result } = renderHook(() => useSelectionContext(), { wrapper })
    act(() => {
      result.current.setSelectedId('a.b.c')
      result.current.setEnumManagerOpen(true)
      result.current.setNewDatapointInitialId('new.0.id')
    })
    expect(result.current.selectedId).toBe('a.b.c')
    expect(result.current.enumManagerOpen).toBe(true)
    expect(result.current.newDatapointInitialId).toBe('new.0.id')
    expect(result.current.historyModalId).toBeNull()
  })
})

describe('SelectionContext — safety', () => {
  it('throws when used outside provider', () => {
    expect(() => renderHook(() => useSelectionContext())).toThrow(
      'useSelectionContext must be used inside SelectionContextProvider'
    )
  })
})

describe('SelectionContext — editorSurface freezes for the editor session', () => {
  function useBoth() {
    return { selection: useSelectionContext(), settings: useAppSettingsContext() }
  }

  it('does not re-resolve while the editor is open', () => {
    const { result } = renderHook(useBoth, { wrapper })
    expect(result.current.selection.editorSurface).toBe('drawer')

    act(() => { result.current.selection.setEditorOpen(true) })
    act(() => {
      result.current.settings.setAppSettings((prev) => ({ ...prev, editorAsModal: true }))
    })
    // The setting flipped, but the editor is still open — the surface must
    // not have followed it.
    expect(result.current.selection.editorSurface).toBe('drawer')

    act(() => {
      result.current.settings.setAppSettings((prev) => ({ ...prev, editorAsModal: false }))
    })
    expect(result.current.selection.editorSurface).toBe('drawer')
  })

  it('re-resolves once the editor closes, ready for the next open', () => {
    const { result } = renderHook(useBoth, { wrapper })
    act(() => { result.current.selection.setEditorOpen(true) })
    act(() => {
      result.current.settings.setAppSettings((prev) => ({ ...prev, editorAsModal: true }))
    })
    expect(result.current.selection.editorSurface).toBe('drawer')

    act(() => { result.current.selection.setEditorOpen(false) })
    expect(result.current.selection.editorSurface).toBe('modal')
  })
})

describe('SelectionContext — editorSurface forces modal in dual-pane mode', () => {
  function useBoth() {
    return { selection: useSelectionContext(), settings: useAppSettingsContext() }
  }

  it('resolves to modal when panel2Open is true, even with editorAsModal false', () => {
    const { result } = renderHook(useBoth, { wrapper })
    expect(result.current.selection.editorSurface).toBe('drawer')

    act(() => {
      result.current.settings.setAppSettings((prev) => ({ ...prev, panel2Open: true, editorAsModal: false }))
    })
    expect(result.current.selection.editorSurface).toBe('modal')
  })

  it('turning panel2Open on while the editor is open does not flip the surface mid-session', () => {
    const { result } = renderHook(useBoth, { wrapper })
    expect(result.current.selection.editorSurface).toBe('drawer')

    act(() => { result.current.selection.setEditorOpen(true) })
    act(() => {
      result.current.settings.setAppSettings((prev) => ({ ...prev, panel2Open: true }))
    })
    // The freeze applies to panel2Open exactly like editorAsModal — the
    // surface must not change while the editor is open.
    expect(result.current.selection.editorSurface).toBe('drawer')
  })

  it('resolves to modal after closing and reopening with panel2Open still on', () => {
    const { result } = renderHook(useBoth, { wrapper })
    act(() => { result.current.selection.setEditorOpen(true) })
    act(() => {
      result.current.settings.setAppSettings((prev) => ({ ...prev, panel2Open: true }))
    })
    expect(result.current.selection.editorSurface).toBe('drawer')

    act(() => { result.current.selection.setEditorOpen(false) })
    expect(result.current.selection.editorSurface).toBe('modal')
  })
})

describe('SelectionContext — editorSurface: no frame swap while open (integration)', () => {
  // Stand-ins for ObjectDrawer/ObjectEditModal: each is a distinct component
  // holding its own local state, so a remount (the bug this freeze prevents)
  // shows up as the typed text reverting to empty.
  function DrawerStub() {
    const [text, setText] = useState('')
    return (
      <div data-testid="frame">
        drawer
        <input aria-label="draft" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
    )
  }
  function ModalStub() {
    const [text, setText] = useState('')
    return (
      <div data-testid="frame">
        modal
        <input aria-label="draft" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
    )
  }

  function Harness() {
    const { editorOpen, editorSurface, setEditorOpen } = useSelectionContext()
    const { setAppSettings } = useAppSettingsContext()
    return (
      <div>
        <button onClick={() => setEditorOpen(true)}>open</button>
        <button onClick={() => setEditorOpen(false)}>close</button>
        <button onClick={() => setAppSettings((prev) => ({ ...prev, editorAsModal: !prev.editorAsModal }))}>
          toggle-setting
        </button>
        <div data-testid="surface">{editorSurface}</div>
        {editorOpen && (editorSurface === 'modal' ? <ModalStub /> : <DrawerStub />)}
      </div>
    )
  }

  function renderHarness() {
    return render(
      <UIContextProvider><SelectionContextProvider><Harness /></SelectionContextProvider></UIContextProvider>
    )
  }

  it('flipping the setting while open does not swap the frame or lose an unsaved draft', async () => {
    const user = userEvent.setup()
    renderHarness()
    await user.click(screen.getByText('open'))
    expect(screen.getByTestId('surface').textContent).toBe('drawer')

    const draft = screen.getByLabelText('draft') as HTMLInputElement
    await user.type(draft, 'unsaved edit')
    expect(draft.value).toBe('unsaved edit')

    await user.click(screen.getByText('toggle-setting'))

    // Still the same frame, still the same unsaved text — no unmount happened.
    expect(screen.getByTestId('surface').textContent).toBe('drawer')
    const draftAfter = screen.getByLabelText('draft') as HTMLInputElement
    expect(draftAfter.value).toBe('unsaved edit')
  })

  it('picks up the new surface the next time the editor opens', async () => {
    const user = userEvent.setup()
    renderHarness()
    await user.click(screen.getByText('open'))
    await user.click(screen.getByText('toggle-setting'))
    expect(screen.getByTestId('surface').textContent).toBe('drawer')

    await user.click(screen.getByText('close'))
    await user.click(screen.getByText('open'))
    expect(screen.getByTestId('surface').textContent).toBe('modal')
  })
})
