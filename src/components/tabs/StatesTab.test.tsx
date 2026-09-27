import { describe, it, expect, afterEach, vi } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import StatesTab from './StatesTab'
import type { StateEntry, Issue } from '../../utils/commonStates'

afterEach(() => cleanup())

const TWO: StateEntry[] = [{ key: '0', label: 'off' }, { key: '1', label: 'on' }]

/** Controlled render with a spy, for asserting what the tab asks for. */
function renderTab(props: Partial<Parameters<typeof StatesTab>[0]> = {}) {
  const setDraft = vi.fn()
  const defaults: Parameters<typeof StatesTab>[0] = {
    draft: TWO,
    setDraft,
    issues: [],
    currentVal: undefined,
    language: 'en',
  }
  render(<StatesTab {...defaults} {...props} />)
  return { setDraft: (props.setDraft as typeof setDraft) ?? setDraft }
}

/** Stateful host, for asserting what the tab looks like after its own edit. */
function Harness({ initial, issues = [], currentVal }: { initial: StateEntry[]; issues?: Issue[]; currentVal?: unknown }) {
  const [draft, setDraft] = useState(initial)
  return <StatesTab draft={draft} setDraft={setDraft} issues={issues} currentVal={currentVal} language="en" />
}

describe('StatesTab — rows', () => {
  it('renders one row per entry', () => {
    renderTab()
    expect((screen.getByTestId('states-key-0') as HTMLInputElement).value).toBe('0')
    expect((screen.getByTestId('states-label-0') as HTMLInputElement).value).toBe('off')
    expect((screen.getByTestId('states-key-1') as HTMLInputElement).value).toBe('1')
    expect((screen.getByTestId('states-label-1') as HTMLInputElement).value).toBe('on')
  })

  it('shows an empty state instead of a header when there are no entries', () => {
    renderTab({ draft: [] })
    expect(screen.getByTestId('states-empty')).toBeDefined()
  })

  it('editing a key reports the whole list back', () => {
    const { setDraft } = renderTab()
    fireEvent.change(screen.getByTestId('states-key-1'), { target: { value: '2' } })
    expect(setDraft).toHaveBeenCalledWith([{ key: '0', label: 'off' }, { key: '2', label: 'on' }])
  })

  it('editing a label reports the whole list back', () => {
    const { setDraft } = renderTab()
    fireEvent.change(screen.getByTestId('states-label-0'), { target: { value: 'Aus' } })
    expect(setDraft).toHaveBeenCalledWith([{ key: '0', label: 'Aus' }, { key: '1', label: 'on' }])
  })

  it('add appends an empty entry and focuses its key input', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-add'))
    expect((screen.getByTestId('states-key-2') as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe(screen.getByTestId('states-key-2'))
  })

  it('delete removes that row', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-delete-0'))
    expect((screen.getByTestId('states-key-0') as HTMLInputElement).value).toBe('1')
    expect(screen.queryByTestId('states-key-1')).toBeNull()
  })
})

describe('StatesTab — issues', () => {
  it('marks a row carrying an error', () => {
    renderTab({ issues: [{ index: 1, kind: 'duplicate-key', severity: 'error' }] })
    expect(screen.getByTestId('states-issue-1').getAttribute('data-severity')).toBe('error')
    expect(screen.getByTestId('states-issue-1').getAttribute('aria-label')).toBe('Duplicate key')
    expect(screen.queryByTestId('states-issue-0')).toBeNull()
  })

  it('marks a row carrying only a warning', () => {
    renderTab({ issues: [{ index: 0, kind: 'non-numeric-key', severity: 'warn' }] })
    expect(screen.getByTestId('states-issue-0').getAttribute('data-severity')).toBe('warn')
  })
})

describe('StatesTab — current value marker', () => {
  it('marks the row whose key is the live value', () => {
    renderTab({ currentVal: 1 })
    expect(screen.queryByTestId('states-current-0')).toBeNull()
    expect(screen.getByTestId('states-current-1')).toBeDefined()
  })

  it('marks nothing when there is no live value', () => {
    renderTab({ currentVal: undefined })
    expect(screen.queryByTestId('states-current-0')).toBeNull()
    expect(screen.queryByTestId('states-current-1')).toBeNull()
  })

  it('renders both an issue icon and the current marker on the same row', () => {
    renderTab({ currentVal: 1, issues: [{ index: 1, kind: 'duplicate-key', severity: 'error' }] })
    expect(screen.getByTestId('states-issue-1')).toBeDefined()
    expect(screen.getByTestId('states-current-1')).toBeDefined()
  })
})

describe('StatesTab — raw JSON mode', () => {
  it('rows are visible and the textarea is not, by default', () => {
    renderTab()
    expect(screen.getByTestId('states-key-0')).toBeDefined()
    expect(screen.queryByTestId('states-raw')).toBeNull()
  })

  it('the toggle shows the draft as JSON', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect((screen.getByTestId('states-raw') as HTMLTextAreaElement).value)
      .toBe(JSON.stringify({ '0': 'off', '1': 'on' }, null, 2))
    expect(screen.queryByTestId('states-key-0')).toBeNull()
  })

  it('an empty draft opens as an empty object', () => {
    render(<Harness initial={[]} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect((screen.getByTestId('states-raw') as HTMLTextAreaElement).value).toBe('{}')
  })

  it('valid JSON updates the draft', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"5":"five"}' } })
    expect(screen.queryByTestId('states-raw-error')).toBeNull()
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect((screen.getByTestId('states-key-0') as HTMLInputElement).value).toBe('5')
    expect((screen.getByTestId('states-label-0') as HTMLInputElement).value).toBe('five')
  })

  it('invalid JSON shows an error and leaves the draft alone', () => {
    const { setDraft } = renderTab()
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"5":' } })
    expect(screen.getByTestId('states-raw-error')).toBeDefined()
    expect(setDraft).not.toHaveBeenCalled()
  })

  it('a JSON array is rejected — the object form is what gets saved', () => {
    const { setDraft } = renderTab()
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '["off","on"]' } })
    expect(screen.getByTestId('states-raw-error')).toBeDefined()
    expect(setDraft).not.toHaveBeenCalled()
  })

  it('an error clears once the text parses again', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{' } })
    expect(screen.getByTestId('states-raw-error')).toBeDefined()
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"0":"off"}' } })
    expect(screen.queryByTestId('states-raw-error')).toBeNull()
  })

  it('rejects a nested object as a label', () => {
    const { setDraft } = renderTab()
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"0":{"nested":"x"}}' } })
    expect(screen.getByTestId('states-raw-error')).toBeDefined()
    expect(setDraft).not.toHaveBeenCalled()
  })

  it('accepts a numeric label and stringifies it', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"0":7}' } })
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect((screen.getByTestId('states-label-0') as HTMLInputElement).value).toBe('7')
  })

  it('reports an invalid raw edit to the host, and withdraws it on unmount', () => {
    const onRawInvalidChange = vi.fn()
    const { unmount } = render(
      <StatesTab draft={TWO} setDraft={vi.fn()} issues={[]} currentVal={undefined} language="en" onRawInvalidChange={onRawInvalidChange} />
    )
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{' } })
    expect(onRawInvalidChange).toHaveBeenLastCalledWith(true)
    unmount()
    expect(onRawInvalidChange).toHaveBeenLastCalledWith(false)
  })

  it('shows integer-like keys first, whatever order the rows had', () => {
    render(<Harness initial={[{ key: 'foo', label: 'a' }, { key: '0', label: 'b' }]} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect((screen.getByTestId('states-raw') as HTMLTextAreaElement).value)
      .toBe(JSON.stringify({ '0': 'b', foo: 'a' }, null, 2))
  })

  it('says so when the draft carries an error the JSON view cannot show', () => {
    renderTab({ draft: [{ key: '', label: 'orphan' }], issues: [{ index: 0, kind: 'empty-key', severity: 'error' }] })
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    expect(screen.getByTestId('states-raw-row-errors')).toBeDefined()
  })

  it('follows a draft the host replaces underneath it', () => {
    function Host() {
      const [draft, setDraft] = useState<StateEntry[]>(TWO)
      return (
        <>
          <button data-testid="host-reload" onClick={() => setDraft([{ key: '9', label: 'nine' }])}>reload</button>
          <StatesTab draft={draft} setDraft={setDraft} issues={[]} currentVal={undefined} language="en" />
        </>
      )
    }
    render(<Host />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"0":"edited"}' } })
    fireEvent.click(screen.getByTestId('host-reload'))
    expect((screen.getByTestId('states-raw') as HTMLTextAreaElement).value)
      .toBe(JSON.stringify({ '9': 'nine' }, null, 2))
  })

  it('leaves the text alone while it is being typed', () => {
    render(<Harness initial={TWO} />)
    fireEvent.click(screen.getByTestId('states-raw-toggle'))
    fireEvent.change(screen.getByTestId('states-raw'), { target: { value: '{"5":   "five"}' } })
    expect((screen.getByTestId('states-raw') as HTMLTextAreaElement).value).toBe('{"5":   "five"}')
  })
})
