import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Layout from './Layout';
import { ThemeProvider } from '../context/ThemeContext';
import { UIContextProvider } from '../context/UIContext';
import { FilterContextProvider } from '../context/FilterContext';
import { SelectionContextProvider, useSelectionContext } from '../context/SelectionContext';

const LS_SIDEBAR_COLLAPSED = 'iobroker-explorer-sidebar-collapsed';

function DrawerToggle() {
  const { drawerOpen, setDrawerOpen } = useSelectionContext();
  return (
    <button onClick={() => setDrawerOpen(!drawerOpen)}>toggle-drawer</button>
  );
}

function renderLayout() {
  return render(
    <ThemeProvider>
      <UIContextProvider>
        <FilterContextProvider>
          <SelectionContextProvider>
            <DrawerToggle />
            <Layout sidebar={<div>sidebar-content</div>}>
              <div>main-content</div>
            </Layout>
          </SelectionContextProvider>
        </FilterContextProvider>
      </UIContextProvider>
    </ThemeProvider>,
  );
}

function collapseButton() {
  return screen.getByLabelText('Collapse sidebar');
}

function expandButton() {
  return screen.getByLabelText('Expand sidebar');
}

// jsdom starts at a desktop width; the resize-driven mobile behavior isn't
// under test here.
beforeEach(() => {
  window.innerWidth = 1024;
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('Layout auto-collapse on drawer open', () => {
  it('collapses the sidebar when the drawer opens and restores it on close, without touching localStorage', async () => {
    const user = userEvent.setup();
    renderLayout();
    // Expanded by default (no stored preference on desktop width).
    expect(collapseButton()).toBeTruthy();

    await user.click(screen.getByText('toggle-drawer'));
    await waitFor(() => expect(expandButton()).toBeTruthy());
    // Auto-collapse must not write the user's persisted preference.
    expect(localStorage.getItem(LS_SIDEBAR_COLLAPSED)).toBeNull();

    await user.click(screen.getByText('toggle-drawer'));
    await waitFor(() => expect(collapseButton()).toBeTruthy());
    expect(localStorage.getItem(LS_SIDEBAR_COLLAPSED)).toBeNull();
  });

  it('does nothing when the sidebar was already collapsed before the drawer opened', async () => {
    localStorage.setItem(LS_SIDEBAR_COLLAPSED, 'true');
    const user = userEvent.setup();
    renderLayout();
    expect(expandButton()).toBeTruthy();

    await user.click(screen.getByText('toggle-drawer'));
    // Still collapsed, and closing the drawer should not expand it either.
    expect(expandButton()).toBeTruthy();
    await user.click(screen.getByText('toggle-drawer'));
    expect(expandButton()).toBeTruthy();
  });

  it('leaves a manual toggle alone: closing the drawer after the user re-expanded does not re-collapse', async () => {
    const user = userEvent.setup();
    renderLayout();

    await user.click(screen.getByText('toggle-drawer'));
    await waitFor(() => expect(expandButton()).toBeTruthy());

    // User manually re-expands while the drawer is still open.
    await user.click(expandButton());
    await waitFor(() => expect(collapseButton()).toBeTruthy());
    expect(localStorage.getItem(LS_SIDEBAR_COLLAPSED)).toBe('false');

    // Closing the drawer must leave the user's choice alone.
    await user.click(screen.getByText('toggle-drawer'));
    await new Promise((r) => setTimeout(r, 50));
    expect(collapseButton()).toBeTruthy();
  });
});
