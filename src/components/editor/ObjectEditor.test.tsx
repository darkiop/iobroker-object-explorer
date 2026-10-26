import { describe, it, expect, vi, afterEach } from 'vitest'
import { useEffect } from 'react'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import type { IoBrokerObject } from '../../types/iobroker'
import type { StateEntry, Issue } from '../../utils/commonStates'

// ── Stubs for hooks with network/context dependencies ──────────────────────

// Shared spies so the save paths can be observed: `putMutate` runs the caller's
// onSuccess so the toast it raises becomes visible to the test, `toastSpy`
// records message *and* type — showToast defaults to 'error', so a missing
// type argument is what B-26 was.
const putMutate = vi.hoisted(() => vi.fn((_vars: unknown, opts?: { onSuccess?: () => void }) => { opts?.onSuccess?.(); }))
const toastSpy = vi.hoisted(() => vi.fn())

vi.mock('../../hooks/useStates', () => ({
  usePutObject: () => ({ mutate: putMutate, isPending: false }),
  useExtendObject: () => ({ mutate: vi.fn(), isPending: false }),
  useStateDetail: () => ({ data: null }),
  useSetState: () => ({ mutate: vi.fn() }),
  useAllRoles: () => ({ data: [] }),
  useAllUnits: () => ({ data: [] }),
  useDeleteObject: () => ({ mutate: vi.fn(), isPending: false }),
  useAllObjects: () => ({ data: {} }),
  useAliasMap: () => ({ data: new Map() }),
  useRoomEnums: () => ({ data: [] }),
  useFunctionEnums: () => ({ data: [] }),
  useUpdateRoomMembership: () => ({ mutate: vi.fn() }),
  useUpdateFunctionMembership: () => ({ mutate: vi.fn() }),
  useCustomSupportedInstances: () => ({ data: [] }),
  useObjectFresh: () => ({ data: null, isFetching: false }),
  useScriptUsages: () => ({ data: null, isLoading: false }),
}))

vi.mock('../../context/ToastContext', () => ({
  useToast: () => toastSpy,
}))

vi.mock('../../context/UIContext', () => ({
  useAppSettingsContext: () => ({
    appSettings: {
      language: 'en',
      adminPort: 8081,
      dateFormat: 'de',
      includeScripts: false,
    },
    expertMode: false,
  }),
}))

vi.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ dark: false }),
}))

vi.mock('../../context/SelectionContext', () => ({
  useSelectionContext: () => ({ setSelectedId: vi.fn() }),
}))

vi.mock('../../utils/coloredId', () => ({
  ColoredId: ({ id }: { id: string }) => <span data-testid="colored-id">{id}</span>,
}))

// Stub tab components to avoid their own hook dependencies
vi.mock('../tabs/DetailsTab', () => ({
  default: () => <div data-testid="details-tab-content">Details</div>,
}))
vi.mock('../tabs/JsonTab', () => ({
  default: ({ draft, onDraftChange }: { draft: string; onDraftChange: (v: string) => void }) => (
    <div data-testid="json-tab-content">
      <textarea data-testid="json-textarea" value={draft} onChange={(e) => onDraftChange(e.target.value)} />
    </div>
  ),
}))
vi.mock('../tabs/AliasTab', () => ({
  default: ({ aliasId, setAliasId }: { aliasId: string; setAliasId: (v: string) => void }) => (
    <div data-testid="alias-tab-content">
      <input data-testid="alias-id" value={aliasId} onChange={(e) => setAliasId(e.target.value)} />
    </div>
  ),
}))
vi.mock('../tabs/CustomTab', () => ({
  default: ({ setCustomDraft }: { setCustomDraft: (d: Record<string, unknown>) => void }) => (
    <div data-testid="custom-tab-content">
      Custom
      <button data-testid="custom-touch" onClick={() => setCustomDraft({ 'history.0': { enabled: true } })}>touch</button>
    </div>
  ),
}))
function StatesTabStub({ draft, setDraft, issues, onRawInvalidChange }: { draft: StateEntry[]; setDraft: (d: StateEntry[]) => void; issues: Issue[]; onRawInvalidChange?: (invalid: boolean) => void }) {
  // Mirrors the real component's withdraw-on-unmount effect: switching away
  // from the States tab must not leave the editor's Save button disabled by
  // an error no longer on screen.
  useEffect(() => () => onRawInvalidChange?.(false), [onRawInvalidChange])
  return (
    <div data-testid="states-tab-content">
      <span data-testid="states-draft">{JSON.stringify(draft)}</span>
      <span data-testid="states-issues">{JSON.stringify(issues)}</span>
      <button data-testid="states-make-duplicate" onClick={() => setDraft([{ key: '1', label: 'a' }, { key: '1', label: 'b' }])}>dup</button>
      <button data-testid="states-clear" onClick={() => setDraft([])}>clear</button>
      <button data-testid="states-raw-invalid" onClick={() => onRawInvalidChange?.(true)}>invalid</button>
    </div>
  )
}
vi.mock('../tabs/StatesTab', () => ({
  default: StatesTabStub,
}))
vi.mock('../tabs/UsageTab', () => ({
  default: () => <div data-testid="usage-tab-content">Usage</div>,
}))

// Stub child modals
vi.mock('../modals/ConfirmDialog', () => ({ default: () => null }))
vi.mock('../modals/CopyDatapointModal', () => ({ default: () => null }))
vi.mock('../modals/RenameDatapointModal', () => ({ default: () => null }))
vi.mock('../modals/MoveDatapointModal', () => ({ default: () => null }))

// ── Import after mocks ─────────────────────────────────────────────────────

import ObjectEditor from './ObjectEditor'

// ── Helpers ───────────────────────────────────────────────────────────────

const STATE_ID = 'test.0.temperature'
const ALIAS_ID = 'alias.0.myDevice.temperature'

function makeObj(id: string, overrides: Partial<IoBrokerObject> = {}): IoBrokerObject {
  return {
    _id: id,
    type: 'state',
    common: { name: 'Temperature', type: 'number', role: 'value', read: true, write: true },
    native: {},
    ...overrides,
  }
}

function renderEditor(props: Partial<Parameters<typeof ObjectEditor>[0]> = {}) {
  const defaults = {
    id: STATE_ID,
    obj: makeObj(STATE_ID),
    onClose: vi.fn(),
    language: 'en' as const,
  }
  return render(<ObjectEditor {...defaults} {...props} />)
}

// Portal renders to document.body — cleanup must be explicit to avoid bleed between tests
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

// ── Tests ─────────────────────────────────────────────────────────────────

describe('ObjectEditor — rendering', () => {
  it('renders the object ID in the header', () => {
    renderEditor()
    const el = screen.getByTestId('colored-id')
    expect(el.textContent).toBe(STATE_ID)
  })

  it('shows Details tab content by default', () => {
    renderEditor()
    expect(screen.getByTestId('details-tab-content')).toBeDefined()
  })

  it('Details tab button is active by default', () => {
    renderEditor()
    const detailsBtn = screen.getByRole('button', { name: 'Details' })
    expect(detailsBtn.className).toContain('border-blue-500')
  })
})

describe('ObjectEditor — tab navigation', () => {
  it('clicking JSON tab switches to JSON content', () => {
    renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'JSON' }))
    expect(screen.getByTestId('json-tab-content')).toBeDefined()
  })

  it('clicking Custom tab switches to Custom content', () => {
    renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }))
    expect(screen.getByTestId('custom-tab-content')).toBeDefined()
  })

  it('clicking Usage tab switches to Usage content', () => {
    renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'Usage' }))
    expect(screen.getByTestId('usage-tab-content')).toBeDefined()
  })

  it('Alias tab visible for alias.0.* IDs', () => {
    renderEditor({ id: ALIAS_ID, obj: makeObj(ALIAS_ID) })
    expect(screen.getByRole('button', { name: 'Alias' })).toBeDefined()
  })

  it('Alias tab NOT visible for non-alias IDs', () => {
    renderEditor()
    expect(screen.queryByRole('button', { name: 'Alias' })).toBeNull()
  })

  it('initialTab prop sets active tab on mount', () => {
    renderEditor({ initialTab: 'json' })
    expect(screen.getByTestId('json-tab-content')).toBeDefined()
    const jsonBtn = screen.getByRole('button', { name: 'JSON' })
    expect(jsonBtn.className).toContain('border-blue-500')
  })
})

describe('ObjectEditor — close behaviour', () => {
  it('Cancel button calls onClose when no unsaved changes', () => {
    const onClose = vi.fn()
    renderEditor({ onClose })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledOnce()
  })

})

describe('ObjectEditor — expert mode', () => {
  it('expert mode wrench button visible for writable objects', () => {
    renderEditor()
    const wrenchBtn = screen.getAllByRole('button').find((b) => b.title === 'Expert mode')
    expect(wrenchBtn).toBeDefined()
  })

  it('expert mode wrench button NOT visible for read-only objects', () => {
    renderEditor({
      obj: makeObj(STATE_ID, {
        common: { name: 'T', type: 'number', role: 'value', read: true, write: false },
      }),
    })
    const wrenchBtn = screen.getAllByRole('button').find((b) => b.title === 'Expert mode')
    expect(wrenchBtn).toBeUndefined()
  })
})

describe('ObjectEditor — drawer contract', () => {
  it('renders inline, not into a portal on document.body', () => {
    const { container } = renderEditor()
    expect(container.querySelector('#object-edit-title')).not.toBeNull()
  })

  it('does not close after a successful save', () => {
    const onClose = vi.fn()
    renderEditor({ onClose, initialTab: 'json' })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    expect(onClose).not.toHaveBeenCalled()
  })

  it('disables Save on tabs with nothing to save', () => {
    // Details/History/Usage have no draft — handleSave silently no-ops for
    // them, so the button must be visibly inert instead of doing nothing.
    renderEditor({ initialTab: 'details' })
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('enables Save on tabs that have a draft to save', () => {
    renderEditor({ initialTab: 'json' })
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  // B-26: the four save paths raised their "Saved" toast without a type, and
  // showToast defaults to 'error' — success looked like failure.
  it('raises a success toast after saving, not an error one', () => {
    renderEditor({ initialTab: 'json' })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    expect(toastSpy).toHaveBeenCalledWith('Saved', 'success')
  })

  it('reports its dirty state to the host', () => {
    const onDirtyChange = vi.fn()
    renderEditor({ onDirtyChange, initialTab: 'json' })
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
    fireEvent.change(screen.getByTestId('json-textarea'), { target: { value: '{"changed":true}' } })
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
  })

  // B-28: while a rename or move dialog is up, the old id leaves the object map
  // before the editor is told where it went, so the host has to know not to
  // read that as a delete-from-elsewhere.
  it('arms the host relocation guard while the rename dialog is open', () => {
    const onRelocateArmed = vi.fn()
    renderEditor({ onRelocateArmed })
    expect(onRelocateArmed).toHaveBeenLastCalledWith(false)
    fireEvent.click(screen.getByRole('button', { name: /Rename/ }))
    expect(onRelocateArmed).toHaveBeenLastCalledWith(true)
  })

  it('arms it for the move dialog too', () => {
    const onRelocateArmed = vi.fn()
    renderEditor({ onRelocateArmed })
    fireEvent.click(screen.getByRole('button', { name: /Move/ }))
    expect(onRelocateArmed).toHaveBeenLastCalledWith(true)
  })
})

// B-23: the JSON draft was seeded once at mount and never re-seeded, so a
// Details-tab edit — which saves per field and refreshes `obj` — left the JSON
// tab showing the pre-edit snapshot, reporting itself dirty without anyone
// typing there, and, on Save, PUTting the stale object back over the edit.
describe('ObjectEditor — the JSON draft follows the object', () => {
  const NEW_NAME = 'Renamed by the Details tab'

  function objWithName(name: string): IoBrokerObject {
    return makeObj(STATE_ID, {
      common: { name, type: 'number', role: 'value', read: true, write: true },
    })
  }

  it('re-seeds an untouched draft when the object changes underneath', () => {
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={objWithName('Temperature')} onClose={vi.fn()} language="en" initialTab="json" />,
    )
    expect((screen.getByTestId('json-textarea') as HTMLTextAreaElement).value).toContain('Temperature')

    rerender(
      <ObjectEditor id={STATE_ID} obj={objWithName(NEW_NAME)} onClose={vi.fn()} language="en" initialTab="json" />,
    )

    expect((screen.getByTestId('json-textarea') as HTMLTextAreaElement).value).toContain(NEW_NAME)
    expect(screen.queryByTestId('draft-stale-reload')).toBeNull()
  })

  it('reports no unsaved changes after such a re-seed', () => {
    const onDirtyChange = vi.fn()
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={objWithName('Temperature')} onClose={vi.fn()} language="en" initialTab="json" onDirtyChange={onDirtyChange} />,
    )
    rerender(
      <ObjectEditor id={STATE_ID} obj={objWithName(NEW_NAME)} onClose={vi.fn()} language="en" initialTab="json" onDirtyChange={onDirtyChange} />,
    )
    // Without the re-seed the editor called this with `true` — a draft nobody
    // typed in, which then armed the host's discard prompt.
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })

  it('keeps a typed draft and flags the conflict instead of silently dropping either side', () => {
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={objWithName('Temperature')} onClose={vi.fn()} language="en" initialTab="json" />,
    )
    fireEvent.change(screen.getByTestId('json-textarea'), { target: { value: '{"typed":true}' } })

    rerender(
      <ObjectEditor id={STATE_ID} obj={objWithName(NEW_NAME)} onClose={vi.fn()} language="en" initialTab="json" />,
    )

    expect((screen.getByTestId('json-textarea') as HTMLTextAreaElement).value).toBe('{"typed":true}')
    expect(screen.getByTestId('draft-stale-reload')).toBeDefined()
  })

  it('discard-and-reload drops the typed draft and clears the flag', () => {
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={objWithName('Temperature')} onClose={vi.fn()} language="en" initialTab="json" />,
    )
    fireEvent.change(screen.getByTestId('json-textarea'), { target: { value: '{"typed":true}' } })
    rerender(
      <ObjectEditor id={STATE_ID} obj={objWithName(NEW_NAME)} onClose={vi.fn()} language="en" initialTab="json" />,
    )

    fireEvent.click(screen.getByTestId('draft-stale-reload'))

    expect((screen.getByTestId('json-textarea') as HTMLTextAreaElement).value).toContain(NEW_NAME)
    expect(screen.queryByTestId('draft-stale-reload')).toBeNull()
  })

  // Saving from the JSON tab changes the object too, and that change arrives
  // exactly like an external one. The first version of the fix therefore
  // warned the user about their own save the moment it landed.
  it('does not warn about the change its own save caused', () => {
    const saved = objWithName('Saved from JSON')
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={objWithName('Temperature')} onClose={vi.fn()} language="en" initialTab="json" />,
    )
    fireEvent.change(screen.getByTestId('json-textarea'), { target: { value: JSON.stringify(saved) } })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))

    // What the mutation's cache patch does: the object comes back as what was
    // just written.
    rerender(
      <ObjectEditor id={STATE_ID} obj={saved} onClose={vi.fn()} language="en" initialTab="json" />,
    )

    expect(screen.queryByTestId('draft-stale-reload')).toBeNull()
    expect((screen.getByTestId('json-textarea') as HTMLTextAreaElement).value).toContain('Saved from JSON')
  })

  it('still warns when the change is somebody else\'s, even right after a save', () => {
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={objWithName('Temperature')} onClose={vi.fn()} language="en" initialTab="json" />,
    )
    fireEvent.change(screen.getByTestId('json-textarea'), { target: { value: '{"typed":true}' } })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    rerender(
      <ObjectEditor id={STATE_ID} obj={objWithName('own save')} onClose={vi.fn()} language="en" initialTab="json" />,
    )
    // Type again, then a genuinely foreign change arrives.
    fireEvent.change(screen.getByTestId('json-textarea'), { target: { value: '{"typed":"again"}' } })
    rerender(
      <ObjectEditor id={STATE_ID} obj={objWithName('changed elsewhere')} onClose={vi.fn()} language="en" initialTab="json" />,
    )

    expect(screen.getByTestId('draft-stale-reload')).toBeDefined()
  })
})

// B-40: the same one-shot seeding as the JSON tab, in the three tabs nobody had
// looked at yet. They now share `useDerivedDraft`, so the checks are the same:
// follow the object while untouched, keep the edits and warn when not.
describe('ObjectEditor — the other drafts follow the object too', () => {
  function aliasObj(target: string): IoBrokerObject {
    return makeObj(ALIAS_ID, {
      common: { name: 'Alias', type: 'number', role: 'value', read: true, write: true, alias: { id: target } },
    })
  }

  it('re-seeds an untouched alias draft', () => {
    const { rerender } = render(
      <ObjectEditor id={ALIAS_ID} obj={aliasObj('test.0.first')} onClose={vi.fn()} language="en" initialTab="alias" />,
    )
    expect((screen.getByTestId('alias-id') as HTMLInputElement).value).toBe('test.0.first')

    rerender(
      <ObjectEditor id={ALIAS_ID} obj={aliasObj('test.0.second')} onClose={vi.fn()} language="en" initialTab="alias" />,
    )

    expect((screen.getByTestId('alias-id') as HTMLInputElement).value).toBe('test.0.second')
    expect(screen.queryByTestId('draft-stale-reload')).toBeNull()
  })

  it('keeps a typed alias draft and warns instead', () => {
    const { rerender } = render(
      <ObjectEditor id={ALIAS_ID} obj={aliasObj('test.0.first')} onClose={vi.fn()} language="en" initialTab="alias" />,
    )
    fireEvent.change(screen.getByTestId('alias-id'), { target: { value: 'test.0.typed' } })

    rerender(
      <ObjectEditor id={ALIAS_ID} obj={aliasObj('test.0.second')} onClose={vi.fn()} language="en" initialTab="alias" />,
    )

    expect((screen.getByTestId('alias-id') as HTMLInputElement).value).toBe('test.0.typed')
    expect(screen.getByTestId('draft-stale-reload')).toBeDefined()
  })

  it('reports the alias tab dirty only against what it was derived from', () => {
    const onDirtyChange = vi.fn()
    const { rerender } = render(
      <ObjectEditor id={ALIAS_ID} obj={aliasObj('test.0.first')} onClose={vi.fn()} language="en" initialTab="alias" onDirtyChange={onDirtyChange} />,
    )
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)

    rerender(
      <ObjectEditor id={ALIAS_ID} obj={aliasObj('test.0.second')} onClose={vi.fn()} language="en" initialTab="alias" onDirtyChange={onDirtyChange} />,
    )
    // Adopted, so still nothing to save — the old comparison rebuilt the alias
    // shape by hand and had to be kept in step with the derivation.
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })
})

describe('ObjectEditor — States tab visibility', () => {
  it('visible for a number state', () => {
    renderEditor()
    expect(screen.getByRole('button', { name: 'States' })).toBeDefined()
  })

  it('visible for a string state', () => {
    renderEditor({ obj: makeObj(STATE_ID, { common: { name: 'Mode', type: 'string', read: true, write: true } }) })
    expect(screen.getByRole('button', { name: 'States' })).toBeDefined()
  })

  it('NOT visible for a boolean state — the map is not evaluated there', () => {
    renderEditor({ obj: makeObj(STATE_ID, { common: { name: 'Switch', type: 'boolean', read: true, write: true } }) })
    expect(screen.queryByRole('button', { name: 'States' })).toBeNull()
  })

  it('NOT visible for a folder', () => {
    renderEditor({ obj: makeObj(STATE_ID, { type: 'folder', common: { name: 'Folder' } }) })
    expect(screen.queryByRole('button', { name: 'States' })).toBeNull()
  })

  it('clicking the States tab switches to its content', () => {
    renderEditor()
    fireEvent.click(screen.getByRole('button', { name: 'States' }))
    expect(screen.getByTestId('states-tab-content')).toBeDefined()
  })

  it('falls back to Details when the type change removes the States tab', () => {
    const numberObj = makeObj(STATE_ID, { common: { name: 'Mode', type: 'number', read: true, write: true } })
    const { rerender } = renderEditor({ obj: numberObj, initialTab: 'states' })
    expect(screen.getByTestId('states-tab-content')).toBeDefined()
    rerender(
      <ObjectEditor
        id={STATE_ID}
        obj={makeObj(STATE_ID, { common: { name: 'Mode', type: 'boolean', read: true, write: true } })}
        onClose={vi.fn()}
        language="en"
      />
    )
    expect(screen.queryByTestId('states-tab-content')).toBeNull()
    expect(screen.getByTestId('details-tab-content')).toBeDefined()
    expect(screen.queryByRole('button', { name: 'States' })).toBeNull()
  })
})

describe('ObjectEditor — States tab draft', () => {
  const legacyObj = makeObj(STATE_ID, {
    common: { name: 'Mode', type: 'number', read: true, write: true, states: ['off', 'on'] },
  })

  it('seeds the draft from the legacy array form', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    expect(screen.getByTestId('states-draft').textContent)
      .toBe(JSON.stringify([{ key: '0', label: 'off' }, { key: '1', label: 'on' }]))
  })

  it('reports no unsaved changes for a legacy map that was only normalised for display', () => {
    const onDirtyChange = vi.fn()
    renderEditor({ obj: legacyObj, initialTab: 'states', onDirtyChange })
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })

  it('Save writes the object form', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    const written = putMutate.mock.calls[0][0] as { obj: IoBrokerObject }
    expect(written.obj.common.states).toEqual({ '0': 'off', '1': 'on' })
    expect(toastSpy).toHaveBeenCalledWith('Saved', 'success')
  })

  it('Save removes common.states when the last entry is deleted', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    fireEvent.click(screen.getByTestId('states-clear'))
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    const written = putMutate.mock.calls[0][0] as { obj: IoBrokerObject }
    expect('states' in written.obj.common).toBe(false)
  })

  it('Save is blocked while a duplicate key stands', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByTestId('states-make-duplicate'))
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))
    expect(putMutate).not.toHaveBeenCalled()
  })

  it('Save is blocked while raw JSON does not parse', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    fireEvent.click(screen.getByTestId('states-raw-invalid'))
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('lets Save go again once the States tab is left and re-entered', () => {
    renderEditor({ obj: legacyObj, initialTab: 'states' })
    fireEvent.click(screen.getByTestId('states-raw-invalid'))
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'JSON' }))
    fireEvent.click(screen.getByRole('button', { name: 'States' }))
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(false)
  })

  // A failed save must leave `markOwnChange` disarmed, or useDerivedDraft reads
  // it as "the draft is untouched" and the next foreign change silently
  // replaces the user's edits instead of raising the stale banner.
  it('keeps a failed save from losing the draft to the next foreign change', () => {
    putMutate.mockImplementationOnce((_vars: unknown, opts?: { onSuccess?: () => void; onError?: (err: unknown) => void }) => {
      opts?.onError?.(new Error('network down'))
    })
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={legacyObj} onClose={vi.fn()} language="en" initialTab="states" />,
    )
    fireEvent.click(screen.getByTestId('states-clear'))
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))

    // A foreign change lands right after the failed save.
    rerender(
      <ObjectEditor
        id={STATE_ID}
        obj={makeObj(STATE_ID, { common: { name: 'Mode', type: 'number', read: true, write: true, states: { '0': 'closed', '1': 'open' } } })}
        onClose={vi.fn()}
        language="en"
        initialTab="states"
      />,
    )

    expect(screen.getByTestId('draft-stale-reload')).toBeDefined()
  })

  it('passes the datapoint type through, so a non-numeric key warns', () => {
    renderEditor({
      obj: makeObj(STATE_ID, { common: { name: 'Mode', type: 'number', read: true, write: true, states: { on: 'On' } } }),
      initialTab: 'states',
    })
    expect(JSON.parse(screen.getByTestId('states-issues').textContent!)).toEqual([
      { index: 0, kind: 'non-numeric-key', severity: 'warn' },
    ])
  })

  it('does not block Save on a warning', () => {
    renderEditor({
      obj: makeObj(STATE_ID, { common: { name: 'Mode', type: 'number', read: true, write: true, states: { on: 'On' } } }),
      initialTab: 'states',
    })
    expect((screen.getByRole('button', { name: /Save/ }) as HTMLButtonElement).disabled).toBe(false)
  })
})

// B-46: three of the five save handlers armed `markOwnChange()` before their
// write and never disarmed it when the write failed. `useDerivedDraft` reads an
// armed flag as "the draft is untouched", so the next foreign change to the
// object replaced the unsaved draft instead of keeping it and raising the stale
// banner — the user lost the edit they had just failed to save. The JSON and
// States handlers already did it correctly, and had the only two tests.
describe('ObjectEditor — a failed save protects the draft', () => {
  function failNextSave() {
    putMutate.mockImplementationOnce((_vars: unknown, opts?: { onSuccess?: () => void; onError?: (err: unknown) => void }) => {
      opts?.onError?.(new Error('network down'))
    })
  }

  it('alias tab', () => {
    failNextSave()
    const { rerender } = render(
      <ObjectEditor id={ALIAS_ID} obj={makeObj(ALIAS_ID)} onClose={vi.fn()} language="en" initialTab="alias" />,
    )
    fireEvent.change(screen.getByTestId('alias-id'), { target: { value: 'my.0.typed' } })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))

    rerender(
      <ObjectEditor
        id={ALIAS_ID}
        obj={makeObj(ALIAS_ID, { common: { name: 'Temperature', type: 'number', read: true, write: true, alias: { id: 'someone.0.else' } } })}
        onClose={vi.fn()}
        language="en"
        initialTab="alias"
      />,
    )

    expect(screen.getByTestId('draft-stale-reload')).toBeDefined()
  })

  it('custom tab', () => {
    failNextSave()
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={makeObj(STATE_ID)} onClose={vi.fn()} language="en" initialTab="custom" />,
    )
    fireEvent.click(screen.getByTestId('custom-touch'))
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))

    rerender(
      <ObjectEditor
        id={STATE_ID}
        obj={makeObj(STATE_ID, { common: { name: 'Temperature', type: 'number', read: true, write: true, custom: { 'sql.0': { enabled: true } } } })}
        onClose={vi.fn()}
        language="en"
        initialTab="custom"
      />,
    )

    expect(screen.getByTestId('draft-stale-reload')).toBeDefined()
  })

  it('smartname tab', () => {
    failNextSave()
    const { rerender } = render(
      <ObjectEditor id={STATE_ID} obj={makeObj(STATE_ID)} onClose={vi.fn()} language="en" initialTab="smartname" />,
    )
    fireEvent.change(screen.getByPlaceholderText('e.g. Living Room Lamp'), { target: { value: 'Living Room Lamp' } })
    fireEvent.click(screen.getByRole('button', { name: /Save/ }))

    rerender(
      <ObjectEditor
        id={STATE_ID}
        obj={makeObj(STATE_ID, { common: { name: 'Temperature', type: 'number', read: true, write: true, smartName: 'Somebody Else' } })}
        onClose={vi.fn()}
        language="en"
        initialTab="smartname"
      />,
    )

    expect(screen.getByTestId('draft-stale-reload')).toBeDefined()
  })
})

describe('ObjectEditor — description banner', () => {
  it('renders common.desc between the header and the tab bar', () => {
    renderEditor({ obj: makeObj(STATE_ID, { common: { name: 'Temperature', desc: 'Measured at the thermostat.' } }) })
    const el = screen.getByTestId('editor-desc')
    expect(el.textContent).toBe('Measured at the thermostat.')
  })

  it('keeps line breaks instead of collapsing them', () => {
    renderEditor({ obj: makeObj(STATE_ID, { common: { name: 'Temperature', desc: 'First line\nsecond line' } }) })
    const el = screen.getByTestId('editor-desc')
    expect(el.textContent).toBe('First line\nsecond line')
    expect(el.className).toContain('whitespace-pre-wrap')
  })

  it('resolves a multilingual desc through the UI language', () => {
    const obj = makeObj(STATE_ID, { common: { name: 'Temperature', desc: { en: 'English desc', de: 'Deutsche Beschreibung' } } })
    renderEditor({ obj, language: 'de' })
    expect(screen.getByTestId('editor-desc').textContent).toBe('Deutsche Beschreibung')
  })

  it('renders nothing when desc is missing', () => {
    renderEditor()
    expect(screen.queryByTestId('editor-desc')).toBeNull()
  })

  it('renders nothing when desc is whitespace only', () => {
    renderEditor({ obj: makeObj(STATE_ID, { common: { name: 'Temperature', desc: '   ' } }) })
    expect(screen.queryByTestId('editor-desc')).toBeNull()
  })
})
