import { describe, it, expect, afterEach } from 'vitest';
import { registerTableContainer, noteTableFocus, focusTableContainer, __resetTableFocus } from './tableFocus';

function container(): HTMLDivElement {
  const el = document.createElement('div');
  el.tabIndex = 0;
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  __resetTableFocus();
  document.body.innerHTML = '';
});

describe('tableFocus', () => {
  it('reports failure while no table is registered', () => {
    expect(focusTableContainer()).toBe(false);
  });

  it('focuses the registered table', () => {
    const el = container();
    registerTableContainer(el);
    expect(focusTableContainer()).toBe(true);
    expect(document.activeElement).toBe(el);
  });

  it('prefers the most recently focused table over the registration order', () => {
    const first = container();
    const second = container();
    registerTableContainer(first);
    registerTableContainer(second);
    // Dual pane: the user drove pane 1 last, so that is the list that must get
    // the arrow keys back — not whichever pane happened to mount later.
    noteTableFocus(first);

    focusTableContainer();
    expect(document.activeElement).toBe(first);
  });

  it('skips a table that unmounted without unregistering', () => {
    const gone = container();
    const alive = container();
    registerTableContainer(alive);
    registerTableContainer(gone);
    gone.remove();

    expect(focusTableContainer()).toBe(true);
    expect(document.activeElement).toBe(alive);
  });

  it('forgets an unregistered table', () => {
    const el = container();
    const unregister = registerTableContainer(el);
    unregister();
    expect(focusTableContainer()).toBe(false);
  });
});
