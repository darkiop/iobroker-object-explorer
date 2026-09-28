import { describe, it, expect, afterEach, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import JsonTab from './JsonTab'

afterEach(() => cleanup())

/** Stateful host, so the textarea behaves like it does inside ObjectEditor. */
function Host({ initial, onDraft }: { initial: string; onDraft?: (v: string) => void }) {
  const [draft, setDraft] = useState(initial)
  return (
    <JsonTab
      draft={draft}
      jsonError={null}
      onDraftChange={(v) => { setDraft(v); onDraft?.(v) }}
    />
  )
}

function editor(): HTMLTextAreaElement {
  return screen.getByRole('textbox') as HTMLTextAreaElement
}

function press(ta: HTMLTextAreaElement, key: string, init: Partial<KeyboardEventInit> = {}) {
  return fireEvent.keyDown(ta, { key, ...init })
}

describe('JsonTab indentation keys', () => {
  it('Tab inserts one indent level instead of moving focus', () => {
    render(<Host initial="{}" />)
    const ta = editor()
    ta.setSelectionRange(0, 0)
    const notPrevented = press(ta, 'Tab')
    expect(notPrevented).toBe(false) // preventDefault() was called
    expect(ta.value).toBe('  {}')
  })

  it('Tab indents every line of a multi-line selection', () => {
    render(<Host initial={'"a": 1\n"b": 2'} />)
    const ta = editor()
    ta.setSelectionRange(0, 13)
    press(ta, 'Tab')
    expect(ta.value).toBe('  "a": 1\n  "b": 2')
  })

  it('Shift+Tab removes one indent level', () => {
    render(<Host initial={'    "a": 1'} />)
    const ta = editor()
    ta.setSelectionRange(6, 6)
    press(ta, 'Tab', { shiftKey: true })
    expect(ta.value).toBe('  "a": 1')
  })

  it('Shift+Tab falls through when there is nothing to remove, so focus can leave', () => {
    render(<Host initial={'"a": 1'} />)
    const ta = editor()
    ta.setSelectionRange(3, 3)
    const notPrevented = press(ta, 'Tab', { shiftKey: true })
    expect(notPrevented).toBe(true) // default not prevented
    expect(ta.value).toBe('"a": 1')
  })

  it('Enter carries the current indent over', () => {
    render(<Host initial={'  "a": 1'} />)
    const ta = editor()
    ta.setSelectionRange(8, 8)
    press(ta, 'Enter')
    expect(ta.value).toBe('  "a": 1\n  ')
  })

  it('Enter between a brace pair opens a block', () => {
    render(<Host initial={'  "a": {}'} />)
    const ta = editor()
    ta.setSelectionRange(8, 8)
    press(ta, 'Enter')
    expect(ta.value).toBe('  "a": {\n    \n  }')
  })

  it('leaves the cursor after the inserted indent', () => {
    render(<Host initial="{}" />)
    const ta = editor()
    ta.setSelectionRange(1, 1)
    press(ta, 'Enter')
    expect(ta.value).toBe('{\n  \n}')
    expect([ta.selectionStart, ta.selectionEnd]).toEqual([4, 4])
  })

  it('reports each edit to the draft owner', () => {
    const onDraft = vi.fn()
    render(<Host initial="{}" onDraft={onDraft} />)
    const ta = editor()
    ta.setSelectionRange(0, 0)
    press(ta, 'Tab')
    expect(onDraft).toHaveBeenCalledWith('  {}')
  })

  it('leaves modified Tab presses to the browser', () => {
    render(<Host initial="{}" />)
    const ta = editor()
    ta.setSelectionRange(0, 0)
    expect(press(ta, 'Tab', { ctrlKey: true })).toBe(true)
    expect(ta.value).toBe('{}')
  })
})
