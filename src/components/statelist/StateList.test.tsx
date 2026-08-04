import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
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
import { UIContextProvider } from '../../context/UIContext';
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
});

// ── Fixtures ───────────────────────────────────────────────────────────────

const IDS = ['test.0.folder.a', 'test.0.folder.b', 'test.0.folder.c'];

const objects: Record<string, IoBrokerObject> = Object.fromEntries(
  IDS.map((id) => [id, { _id: id, type: 'state', common: { name: id.split('.').pop()!, type: 'number', role: 'value', read: true, write: true }, native: {} } as IoBrokerObject]),
);

const states: Record<string, IoBrokerState> = Object.fromEntries(
  IDS.map((id) => [id, { val: 1, ack: true, ts: 0, lc: 0, from: 'test' } as IoBrokerState]),
);

const panelValue: PanelContextValue = {
  panelId: 1,
  colFilters: {},
  handleColFilterChange: () => {},
  pattern: '*',
  handleSearch: () => {},
  treeFilter: null,
  handleClearTreeFilter: () => {},
  sidebarToggleSeq: 0,
  fulltextEnabled: false,
  handleTreeScope: () => {},
  resetAllFilters: () => {},
};

/** Mirrors the selection context into the DOM so tests can assert on it. */
function SelectionProbe() {
  const { selectedId, editorOpen } = useSelectionContext();
  return <div data-testid="probe">{`${selectedId ?? '-'}|${editorOpen ? 'open' : 'closed'}`}</div>;
}

function renderList(props: Partial<Parameters<typeof StateList>[0]> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={qc}>
      <UIContextProvider>
        <ToastProvider>
          <FilterContextProvider>
            <CommandProvider>
              <SelectionContextProvider>
                <SelectionProbe />
                <PanelContextProvider value={panelValue}>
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
    </QueryClientProvider>,
  );
  return result;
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
