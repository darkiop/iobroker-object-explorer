import { describe, it, expect, afterEach, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import JsonTab from './JsonTab'

afterEach(() => cleanup())

/** Stateful host, so the textarea behaves like it does inside ObjectEditor. */
function Host({ initial, onDraft, jsonError = null }: {
  initial: string
  onDraft?: (v: string) => void
  jsonError?: string | null
}) {
  const [draft, setDraft] = useState(initial)
  return (
    <JsonTab
      draft={draft}
      jsonError={jsonError}
      onDraftChange={(v) => { setDraft(v); onDraft?.(v) }}
    />
  )
}

function gutterLines(): string[] {
  const gutter = screen.getByTestId('json-gutter')
  return Array.from(gutter.querySelectorAll(':scope > div > div')).map((el) => el.textContent ?? '')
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

describe('JsonTab gutter', () => {
  it('numbers every line of the document', () => {
    render(<Host initial={'{\n  "a": 1\n}'} />)
    expect(gutterLines()).toEqual(['1', '2', '3'])
  })

  it('counts a trailing empty line', () => {
    render(<Host initial={'{}\n'} />)
    expect(gutterLines()).toEqual(['1', '2'])
  })

  it('grows as lines are added', () => {
    render(<Host initial="{}" />)
    expect(gutterLines()).toEqual(['1'])
    const ta = editor()
    ta.setSelectionRange(1, 1)
    press(ta, 'Enter')
    expect(gutterLines()).toEqual(['1', '2', '3'])
  })

  it('keeps the width free of padding, so two-digit numbers cannot wrap', () => {
    // Preflight is border-box: horizontal padding on the `Nch` element would
    // eat the width and break every number after 9 into one digit per line.
    render(<Host initial={Array.from({ length: 12 }, (_, i) => `"k${i}": 1`).join('\n')} />)
    const gutter = screen.getByTestId('json-gutter')
    const inner = gutter.firstElementChild as HTMLElement
    expect(gutter.className).toContain('px-2')
    expect(inner.style.paddingLeft).toBe('')
    expect(inner.style.paddingRight).toBe('')
    expect(inner.style.whiteSpace).toBe('nowrap')
    expect(gutterLines()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'])
  })

  it('widens to fit the highest number', () => {
    render(<Host initial={Array.from({ length: 12 }, (_, i) => `"k${i}": 1`).join('\n')} />)
    const inner = screen.getByTestId('json-gutter').firstElementChild as HTMLElement
    // minWidth, not width: a number must never be clipped by a box too small for it.
    expect(inner.style.minWidth).toBe('2ch')
  })

  it('marks the line a parse error points at', () => {
    render(<Host
      initial={'{\n  "a": 1\n  "b": 2\n}'}
      jsonError={`Invalid JSON: Expected ',' or '}' after property value in JSON at position 11 (line 3 column 3)`}
    />)
    const marked = screen.getByTestId('json-gutter').querySelectorAll('.text-red-500')
    expect(marked).toHaveLength(1)
    expect(marked[0].textContent).toBe('3')
  })

  it('marks nothing when the error carries no position', () => {
    render(<Host initial={'{\n}'} jsonError="Save failed: Error: 500" />)
    expect(screen.getByTestId('json-gutter').querySelectorAll('.text-red-500')).toHaveLength(0)
  })

  it('stays out of the accessibility tree', () => {
    render(<Host initial={'{\n}'} />)
    expect(screen.getByTestId('json-gutter').getAttribute('aria-hidden')).toBe('true')
  })

  it('shares the editor vertical metrics, so numbers line up', () => {
    render(<Host initial={'{\n}'} />)
    const inner = screen.getByTestId('json-gutter').firstElementChild as HTMLElement
    const ta = editor()
    expect(inner.style.fontSize).toBe(ta.style.fontSize)
    expect(inner.style.lineHeight).toBe(ta.style.lineHeight)
    expect(inner.style.paddingTop).toBe('16px')
  })
})
