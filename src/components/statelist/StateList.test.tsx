import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { IoBrokerObject, IoBrokerState } from '../../types/iobroker';

// ── Stubs ──────────────────────────────────────────────────────────────────
// The table pulls in the whole mutation barrel plus every heavy modal. None of
// that matters for keyboard handling or the sep row's affordances, so the
// barrel is replaced wholesale and the modals rendered as null.

vi.mock('../../hooks/useStates', () => ({
  useExtendObject: () => ({ mutate: vi.fn(), isPending: false }),
  useAllRoles: () => ({ data: [] }),
  useAllUnits: () => ({ data: [] }),
  useDeleteObject: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteObjectsMany: () => ({ mutate: vi.fn(), isPending: false }),
  useRoomEnums: () => ({ data: [] }),
  useFunctionEnums: () => ({ data: [] }),
  useDirectRoomMembers: () => ({ data: [] }),
  useDirectFunctionMembers: () => ({ data: [] }),
  useUpdateRoomMembership: () => ({ mutate: vi.fn() }),
  useUpdateRoomMembershipBatch: () => ({ mutate: vi.fn() }),
  useUpdateFunctionMembership: () => ({ mutate: vi.fn() }),
  useUpdateFunctionMembershipBatch: () => ({ mutate: vi.fn() }),
  useAllScriptSources: () => ({ data: null, isFetching: false, refetch: vi.fn() }),
  useAllObjects: () => ({ data: {} }),
  useSetState: () => ({ mutate: vi.fn() }),
  useObjectFresh: () => ({ data: null, isFetching: false }),
  useStateDetail: () => ({ data: null }),
  usePutObject: () => ({ mutate: vi.fn(), isPending: false }),
}));

// jsdom gives every element a zero-size rect, so the real virtualizer computes
// an empty window and renders no rows at all. This stub windows nothing and
// hands out every item — these tests are about what a row offers and how the
// keyboard moves between them, not about virtualization.
// Shared so a test can assert every rendered <tr> registers itself (B-19).
const measureSpy = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-virtual', () => ({
  useVirtualizer: ({ count, estimateSize }: { count: number; estimateSize: () => number }) => ({
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({
      index,
      key: index,
      start: index * estimateSize(),
      end: (index + 1) * estimateSize(),
      size: estimateSize(),
      lane: 0,
    })),
    getTotalSize: () => count * estimateSize(),
    scrollToIndex: () => {},
    // Real rows report their height through this; jsdom measures every element as
    // 0×0, so measuring for real here would collapse the whole list. The stub keeps
    // the estimate-only geometry above and just records who called it.
    measureElement: measureSpy,
    measure: () => {},
  }),
}));

// ColoredId splits an id into one <span> per segment, so no single node's text
// equals the full id — same workaround as ObjectEditor.test.tsx.
vi.mock('../../utils/coloredId', () => ({
  ColoredId: ({ id }: { id: string }) => <span>{id}</span>,
}));

vi.mock('../modals/StateListModals', () => ({ default: () => null }));
vi.mock('../modals/VirtualFoldersModal', () => ({ default: () => null }));
vi.mock('../modals/TrashModal', () => ({ default: () => null }));
vi.mock('../modals/DbOverviewModal', () => ({ default: () => null }));

import StateList from './StateList';
import { PanelContextProvider, type PanelContextValue } from '../../context/PanelContext';
import { CommandProvider } from '../../context/CommandContext';
import { FilterContextProvider } from '../../context/FilterContext';
import { SelectionContextProvider, useSelectionContext } from '../../context/SelectionContext';
import { UIContextProvider, ROW_PADDING_Y } from '../../context/UIContext';
import { ToastProvider } from '../../context/ToastContext';

// ── Environment ────────────────────────────────────────────────────────────

beforeAll(() => {
  // jsdom has neither, and StateList observes its container while the
  // virtualizer observes the scroll element.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollTo = () => {};
  // Every element in jsdom measures 0×0, so the virtualizer would compute a
  // zero-height window and render no rows at all.
  Element.prototype.getBoundingClientRect = function getBoundingClientRect(this: Element) {
    return { x: 0, y: 0, top: 0, left: 0, right: 1200, bottom: 800, width: 1200, height: 800, toJSON: () => ({}) } as DOMRect;
  };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  measureSpy.mockClear();
  handleColFilterChangeSpy.mockClear();
});

// ── Fixtures ───────────────────────────────────────────────────────────────

const IDS = ['test.0.folder.a', 'test.0.folder.b', 'test.0.folder.c'];

const objects: Record<string, IoBrokerObject> = Object.fromEntries(
  IDS.map((id) => [id, { _id: id, type: 'state', common: { name: id.split('.').pop()!, type: 'number', role: 'value', read: true, write: true }, native: {} } as IoBrokerObject]),
);

const states: Record<string, IoBrokerState> = Object.fromEntries(
  IDS.map((id) => [id, { val: 1, ack: true, ts: 0, lc: 0, from: 'test' } as IoBrokerState]),
);

const handleColFilterChangeSpy = vi.fn();

const panelValue: PanelContextValue = {
  panelId: 1,
  colFilters: {},
  handleColFilterChange: handleColFilterChangeSpy,
  pattern: '*',
  handleSearch: () => {},
  treeFilter: null,
  handleClearTreeFilter: () => {},
  fulltextEnabled: false,
  handleTreeScope: () => {},
  resetAllFilters: () => {},
};

/** Mirrors the selection context into the DOM so tests can assert on it. */
function SelectionProbe() {
  const { selectedId, editorOpen } = useSelectionContext();
  return <div data-testid="probe">{`${selectedId ?? '-'}|${editorOpen ? 'open' : 'closed'}`}</div>;
}

function listTree(
  qc: QueryClient,
  props: Partial<Parameters<typeof StateList>[0]> = {},
  panelOverrides: Partial<PanelContextValue> = {},
) {
  return (
    <QueryClientProvider client={qc}>
      <UIContextProvider>
        <ToastProvider>
          <FilterContextProvider>
            <CommandProvider>
              <SelectionContextProvider>
                <SelectionProbe />
                <PanelContextProvider value={{ ...panelValue, ...panelOverrides }}>
                  <StateList
                    ids={IDS}
                    states={states}
                    objects={objects}
                    roomMap={{}}
                    functionMap={{}}
                    aliasMap={new Map()}
                    allObjectIds={new Set(IDS)}
                    exportIds={IDS}
                    onNavigateTo={() => {}}
                    {...props}
                  />
                </PanelContextProvider>
              </SelectionContextProvider>
            </CommandProvider>
          </FilterContextProvider>
        </ToastProvider>
      </UIContextProvider>
    </QueryClientProvider>
  );
}

function renderList(
  props: Partial<Parameters<typeof StateList>[0]> = {},
  panelOverrides: Partial<PanelContextValue> = {},
) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { rerender, ...rest } = render(listTree(qc, props, panelOverrides));
  return {
    ...rest,
    rerender: (nextProps: Partial<Parameters<typeof StateList>[0]> = {}) =>
      rerender(listTree(qc, { ...props, ...nextProps }, panelOverrides)),
  };
}

function tableContainer(): HTMLElement {
  return screen.getByRole('grid').parentElement as HTMLElement;
}

function probe(): string {
  return screen.getByTestId('probe').textContent ?? '';
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('StateList — keyboard', () => {
  // B-18: the Enter branch only moved the selection and left `editorOpen`
  // alone, so nothing visible happened.
  it('Enter on the focused row opens the editor', () => {
    renderList();
    const container = tableContainer();
    fireEvent.keyDown(container, { key: 'ArrowDown' });
    expect(probe()).toBe('-|closed');
    fireEvent.keyDown(container, { key: 'Enter' });
    expect(probe()).toBe(`${IDS[0]}|open`);
  });

  // B-20: a click sets only the selection, so the first arrow key restarted at
  // the top of the list instead of stepping off the clicked row.
  it('continues from the clicked row instead of jumping to the top', () => {
    renderList({ groupByPathOverride: false });
    const container = tableContainer();
    fireEvent.click(screen.getByText(IDS[1]));
    expect(probe()).toBe(`${IDS[1]}|open`);
    fireEvent.keyDown(container, { key: 'ArrowDown' });
    expect(probe()).toBe(`${IDS[2]}|open`);
  });

  // B-20, second half: grouping draws every subgroup before its parent's own
  // leaves, so walking the flat `filteredIds` order hopped into folders that
  // sit elsewhere on screen. `alpha` and `gamma` are direct leaves of `test.0`,
  // `beta.x` lives one level deeper and is drawn above both.
  it('steps through the rows in the order they are drawn, not in sort order', () => {
    const grouped = ['test.0.alpha', 'test.0.beta.x', 'test.0.gamma'];
    const groupedObjects = Object.fromEntries(
      grouped.map((id) => [id, { _id: id, type: 'state', common: { name: id, type: 'number', read: true, write: true }, native: {} } as IoBrokerObject]),
    );
    renderList({
      ids: grouped,
      objects: groupedObjects,
      states: Object.fromEntries(grouped.map((id) => [id, { val: 1, ack: true, ts: 0, lc: 0, from: 'test' } as IoBrokerState])),
      allObjectIds: new Set(grouped),
      exportIds: grouped,
    });
    const container = tableContainer();
    // Focus the first navigable row, then commit it so the arrows carry the
    // selection instead of only the focus ring.
    fireEvent.keyDown(container, { key: 'ArrowDown' });
    fireEvent.keyDown(container, { key: 'Enter' });
    expect(probe()).toBe('test.0.beta.x|open');
    fireEvent.keyDown(container, { key: 'ArrowDown' });
    expect(probe()).toBe('test.0.alpha|open');
    fireEvent.keyDown(container, { key: 'ArrowDown' });
    expect(probe()).toBe('test.0.gamma|open');
    fireEvent.keyDown(container, { key: 'ArrowUp' });
    expect(probe()).toBe('test.0.alpha|open');
  });
});

describe('StateList — Escape clears header filters', () => {
  it('clears every column filter set in this pane, on top of the focus ring', () => {
    renderList({}, { colFilters: { id: 'foo', name: 'bar' } });
    const container = tableContainer();
    fireEvent.keyDown(container, { key: 'Escape' });
    expect(handleColFilterChangeSpy).toHaveBeenCalledWith({});
  });

  it('does nothing (no spurious commit) when no column filter is set', () => {
    renderList({}, { colFilters: {} });
    const container = tableContainer();
    fireEvent.keyDown(container, { key: 'Escape' });
    expect(handleColFilterChangeSpy).not.toHaveBeenCalled();
  });
});

describe('StateList — group separator row', () => {
  // B-29: groups start collapsed, so the only separator row is the outermost
  // one, `test`. useAllObjects is stubbed empty, so it has no object of its own
  // — exactly a virtual folder. The tree offers the pencil for those, the
  // table did not.
  // The pencil carries no accessible name, hence the icon-class lookup.
  function pencilButton(root: HTMLElement): HTMLButtonElement | null {
    return root.querySelector('tbody tr .lucide-pencil')?.closest('button') ?? null;
  }

  it('offers the edit pencil on a folder that has no object of its own', () => {
    const { container: root } = renderList();
    expect(pencilButton(root)).not.toBeNull();
  });

  it('opens the editor on that folder, which materialises it on save', () => {
    const { container: root } = renderList();
    fireEvent.click(pencilButton(root)!);
    expect(probe()).toBe('test|open');
  });

  // The row-height setting drives --row-py; the separator row used to hardcode
  // py-1.5 and ignored it, so only value rows resized. It must carry the same
  // --row-py the state rows get (default rowHeight = 'comfortable').
  it('stamps --row-py on the separator row so row height applies to it too', () => {
    const { container: root } = renderList();
    const sep = root.querySelector('tbody tr.group\\/sep') as HTMLElement;
    expect(sep.style.getPropertyValue('--row-py')).toBe(ROW_PADDING_Y.comfortable);
  });

  it('clicking the separator row Set as filter button sets the column id filter to the folder prefix', () => {
    renderList();

    fireEvent.click(screen.getByRole('button', { name: 'Set as filter' }));

    expect(handleColFilterChangeSpy).toHaveBeenCalledWith({ id: 'test' });
  });
});

// B-19: the virtualizer ran on estimateSize alone, so its idea of where a row sits
// drifted from the DOM — separator rows are shorter than the estimate, rows with a
// description taller. Both branches of the render now report their real height, which
// they can only do if they carry data-index and hand their node to measureElement.
// The measuring itself is untestable here (jsdom sizes everything 0×0) and stays with
// the manual tests B3 and C2.
describe('StateList — virtualizer measurement', () => {
  function indexedRows(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>('tbody tr[data-index]')];
  }

  it('registers the separator row', () => {
    // Groups start collapsed, so `test` is the only row drawn.
    const { container: root } = renderList();
    const rows = indexedRows(root);

    expect(rows.map((r) => r.getAttribute('data-index'))).toEqual(['0']);
    expect(rows[0].className).toContain('group/sep');
    expect(measureSpy).toHaveBeenCalledWith(rows[0]);
  });

  it('registers every state row, each under its own index', () => {
    const { container: root } = renderList({ groupByPathOverride: false });
    const rows = indexedRows(root);

    expect(rows.map((r) => r.getAttribute('data-index'))).toEqual(['0', '1', '2']);
    for (const row of rows) expect(measureSpy).toHaveBeenCalledWith(row);
  });
});

describe('StateList — font-size ladder', () => {
  it('marks the scroll container for the CSS ladder and icon scope', () => {
    renderList();
    const container = tableContainer();
    // No @testing-library/jest-dom in this project — plain DOM assertions only.
    expect(container.classList.contains('oe-fs-scope')).toBe(true);
    expect(container.getAttribute('data-table-fontsize')).toBe('normal');
  });
});

// B-21: the refit hung off a sidebar-toggle counter, so closing the drawer with
// the sidebar already collapsed changed the container width without anything
// refitting — the columns kept their old pixel widths and the freed space
// stayed empty. It now follows the container's own width.
describe('StateList — column refit follows the container width', () => {
  const LS_WIDTHS = 'iobroker-col-widths';

  /** jsdom reports 0 for every clientWidth, and the refit is driven by exactly
   *  that number — so the width has to be faked at the prototype and stay
   *  changeable, the way a real layout change makes it change. */
  function withWidth(initial: number) {
    let current = initial;
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get() { return current; },
    });
    return {
      set(next: number) { current = next; },
      restore() { delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth; },
    };
  }

  /** Fires only the observers that actually watch the given element, so a
   *  version that computes the right width but forgets to observe the
   *  container fails these tests instead of passing them. */
  function withRecordingObserver(): { fire: (el: Element) => void; restore: () => void } {
    const entries: { cb: () => void; els: Element[] }[] = [];
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      private entry: { cb: () => void; els: Element[] };
      constructor(cb: () => void) { this.entry = { cb, els: [] }; entries.push(this.entry); }
      observe(el: Element) { this.entry.els.push(el); }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    return {
      fire: (el: Element) => {
        const watching = entries.filter((e) => e.els.includes(el));
        expect(watching.length).toBeGreaterThan(0);
        watching.forEach((e) => e.cb());
      },
      restore: () => { globalThis.ResizeObserver = original; },
    };
  }

  it('refits after the container width changes, and not while it stays put', async () => {
    const width = withWidth(1200);
    const ro = withRecordingObserver();
    try {
      renderList();
      const container = tableContainer();
      // The mount-time auto-fit (autoFitRef) writes once through a rAF; wait
      // for it, then clear, so only a width-driven refit can write from here.
      await waitFor(() => expect(localStorage.getItem(LS_WIDTHS)).not.toBeNull());
      localStorage.removeItem(LS_WIDTHS);

      // Same width as at mount — an observer callback alone must not refit,
      // or every unrelated resize notification would rewrite the widths.
      ro.fire(container);
      // Comfortably past REFIT_DEBOUNCE_MS (120 ms) even on a loaded machine —
      // a run alongside the production build tripped the tighter margin.
      await new Promise((r) => setTimeout(r, 500));
      expect(localStorage.getItem(LS_WIDTHS)).toBeNull();

      // The drawer closing: the container really did get wider.
      width.set(1800);
      ro.fire(container);
      await waitFor(() => expect(localStorage.getItem(LS_WIDTHS)).not.toBeNull());
    } finally {
      ro.restore();
      width.restore();
    }
  });

  it('ignores a change below the scrollbar threshold, so a fit cannot feed itself', async () => {
    const width = withWidth(1200);
    const ro = withRecordingObserver();
    try {
      renderList();
      const container = tableContainer();
      await waitFor(() => expect(localStorage.getItem(LS_WIDTHS)).not.toBeNull());
      localStorage.removeItem(LS_WIDTHS);

      // A scrollbar appearing or disappearing is a handful of pixels, and it is
      // the fit itself that makes that happen.
      width.set(1194);
      ro.fire(container);
      // Comfortably past REFIT_DEBOUNCE_MS (120 ms) even on a loaded machine —
      // a run alongside the production build tripped the tighter margin.
      await new Promise((r) => setTimeout(r, 500));

      expect(localStorage.getItem(LS_WIDTHS)).toBeNull();
    } finally {
      ro.restore();
      width.restore();
    }
  });
});

// B-33: the toolbar's view toggles disagreed about what "lit" meant. Three of
// the four styled themselves so that their own default state was highlighted,
// which read as "something is switched on here" on a fresh install. The rule is
// now one: lit means the setting deviates from its default.
describe('StateListToolbar — lit means "deviates from the default"', () => {
  const LIT = 'bg-blue-500/15';

  function toggleByTitle(re: RegExp): HTMLButtonElement {
    const match = screen.getAllByRole('button').find((b) => re.test(b.getAttribute('title') ?? ''));
    if (!match) throw new Error(`no toolbar button matching ${re}`);
    return match as HTMLButtonElement;
  }

  it('leaves every view toggle unlit while the settings are untouched', () => {
    renderList();
    // showDesc, groupByPath and shortenGroupPaths all default to true and used
    // to light up in exactly that state.
    expect(toggleByTitle(/description in Name column/).className).not.toContain(LIT);
    expect(toggleByTitle(/alias source\/target lines/).className).not.toContain(LIT);
    expect(toggleByTitle(/flat view|grouped view/).className).not.toContain(LIT);
    expect(toggleByTitle(/full paths|Shorten paths/).className).not.toContain(LIT);
  });

  // B-39: this was the only toggle in the row that changed its icon with its
  // state, and swapped to a third glyph on hover — so after a click the control
  // no longer looked like the one that had just been used.
  it('keeps one glyph on the grouping toggle across a state change', () => {
    renderList();
    const iconOf = (b: HTMLElement) => b.querySelector('svg')?.getAttribute('class') ?? '';
    const before = iconOf(toggleByTitle(/flat view|grouped view/));
    expect(before).toContain('lucide-rows-3');

    fireEvent.click(toggleByTitle(/flat view|grouped view/));

    const after = toggleByTitle(/flat view|grouped view/);
    expect(iconOf(after)).toBe(before);
    // The hover swap rendered a second, hidden icon next to the visible one.
    expect(after.querySelectorAll('svg').length).toBe(1);
  });

  // Same pass as B-39: the shorten-paths button used to be rendered only while
  // grouping was on, so the row grew and shrank and everything to its right
  // moved. It stays, disabled, when it has nothing to act on.
  it('keeps the shorten-paths toggle in place, disabled, in the flat view', () => {
    renderList();
    const shorten = () => toggleByTitle(/full paths|Shorten paths|grouped view only|Only applies/);
    expect((shorten() as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(toggleByTitle(/flat view|grouped view/));

    const after = shorten() as HTMLButtonElement;
    expect(after).toBeTruthy();
    expect(after.disabled).toBe(true);
  });

  it('lights a toggle once it is moved off its default', () => {
    renderList();
    const desc = toggleByTitle(/description in Name column/);
    fireEvent.click(desc);
    expect(toggleByTitle(/description in Name column/).className).toContain(LIT);
  });
});

const LS_APP_SETTINGS = 'iobroker-app-settings';

describe('StateListToolbar — per-pane search chip', () => {
  it('stays hidden in single-pane mode even with a non-default pattern', () => {
    renderList({}, { pattern: 'alias.0.*' });
    expect(screen.queryByText('alias.0.*')).toBeNull();
  });

  it('stays hidden when the pattern is the default', () => {
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({}, { pattern: '*' });
    expect(screen.queryByText('*')).toBeNull();
  });

  it('shows the plain pattern in dual-pane mode', () => {
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({}, { pattern: 'alias.0.*' });
    expect(screen.getByText('alias.0.*')).toBeTruthy();
  });

  it('prefixes the pattern when fulltext search is active', () => {
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({}, { pattern: 'kitchen', fulltextEnabled: true });
    expect(screen.getByText('Fulltext: kitchen')).toBeTruthy();
  });

  it("clears the pattern via handleSearch when the chip's X is clicked", () => {
    const handleSearchSpy = vi.fn();
    localStorage.setItem(LS_APP_SETTINGS, JSON.stringify({ panel2Open: true }));
    renderList({}, { pattern: 'alias.0.*', handleSearch: handleSearchSpy });
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(handleSearchSpy).toHaveBeenCalledWith('*');
  });
});


// A Source/Target link clicked in the other pane narrows this pane to the one
// target id — which sits inside a collapsed group, so without the signal the
// pane draws nothing but the outermost separator row.
describe('StateList — expandGroupsSignal', () => {
  function rowIds(root: HTMLElement): string[] {
    return [...root.querySelectorAll<HTMLElement>('tbody tr[data-index]')].map((r) => r.textContent ?? '');
  }

  it('leaves groups collapsed on mount, whatever the signal value is', () => {
    const { container: root } = renderList({ expandGroupsSignal: 7 });
    expect(rowIds(root).length).toBe(1);
  });

  it('expands every group when the signal changes', () => {
    const { container: root, rerender } = renderList({ expandGroupsSignal: 0 });
    expect(rowIds(root).length).toBe(1);

    rerender({ expandGroupsSignal: 1 });

    const ids = rowIds(root);
    expect(ids.length).toBeGreaterThan(1);
    for (const id of IDS) expect(ids.some((t) => t.includes(id.split('.').pop()!))).toBe(true);
  });
});
