import { describe, it, expect } from 'vitest';
import { panelSlotClasses, panelOrderStyles, dividerDragWidth } from './panelSlots';
import type { PanelSlotInput } from './panelSlots';

describe('panelSlotClasses', () => {
  it('leaves both panes in place when the drawer is closed', () => {
    const r = panelSlotClasses({ editorOpen: false, panel2Open: true, activePanelIdx: 0, editorAsModal: false });
    expect(r).toEqual({ panel1: '', panel2: '' });
  });

  it('hides panel 2 when the drawer is open and panel 1 is active', () => {
    const r = panelSlotClasses({ editorOpen: true, panel2Open: true, activePanelIdx: 0, editorAsModal: false });
    expect(r).toEqual({ panel1: 'max-md:hidden', panel2: 'hidden' });
  });

  it('moves panel 2 into the left slot when it is the active one', () => {
    const r = panelSlotClasses({ editorOpen: true, panel2Open: true, activePanelIdx: 1, editorAsModal: false });
    expect(r).toEqual({ panel1: 'hidden', panel2: 'max-md:hidden' });
  });

  it('ignores activePanelIdx when there is no second pane', () => {
    const r = panelSlotClasses({ editorOpen: true, panel2Open: false, activePanelIdx: 1, editorAsModal: false });
    expect(r).toEqual({ panel1: 'max-md:hidden', panel2: '' });
  });

  it('leaves both panes in place when the editor is the full-screen dialog, even open with dual pane active', () => {
    const r = panelSlotClasses({ editorOpen: true, panel2Open: true, activePanelIdx: 0, editorAsModal: true });
    expect(r).toEqual({ panel1: '', panel2: '' });
  });

  it('the dialog surface overrides the closed case too — always both panes visible', () => {
    const r = panelSlotClasses({ editorOpen: false, panel2Open: true, activePanelIdx: 1, editorAsModal: true });
    expect(r).toEqual({ panel1: '', panel2: '' });
  });

  it('never emits an order class, so the drawer cannot sort ahead of the pane', () => {
    const cases: PanelSlotInput[] = [
      { editorOpen: false, panel2Open: true, activePanelIdx: 0, editorAsModal: false },
      { editorOpen: true, panel2Open: true, activePanelIdx: 0, editorAsModal: false },
      { editorOpen: true, panel2Open: true, activePanelIdx: 1, editorAsModal: false },
      { editorOpen: true, panel2Open: false, activePanelIdx: 0, editorAsModal: false },
      { editorOpen: true, panel2Open: false, activePanelIdx: 1, editorAsModal: false },
      { editorOpen: true, panel2Open: true, activePanelIdx: 0, editorAsModal: true },
    ];
    for (const input of cases) {
      const r = panelSlotClasses(input);
      expect(r.panel1).not.toMatch(/order/);
      expect(r.panel2).not.toMatch(/order/);
    }
  });
});

describe('panelOrderStyles', () => {
  it('unswapped: panel 1 left, panel 2 right, divider in the middle', () => {
    const r = panelOrderStyles(false);
    expect(r).toEqual({ panel1: -3, divider: -2, panel2: -1 });
  });

  it('swapped: panel 1 right, panel 2 left, divider still in the middle', () => {
    const r = panelOrderStyles(true);
    expect(r).toEqual({ panel1: -1, divider: -2, panel2: -3 });
  });

  it('all three values stay negative, so the drawer\'s implicit order 0 always sorts last', () => {
    for (const swapped of [false, true]) {
      const r = panelOrderStyles(swapped);
      expect(r.panel1).toBeLessThan(0);
      expect(r.divider).toBeLessThan(0);
      expect(r.panel2).toBeLessThan(0);
    }
  });
});

describe('dividerDragWidth', () => {
  it('unswapped: raw pct passes through as panel 1 width', () => {
    expect(dividerDragWidth(35, false)).toBe(35);
  });

  it('swapped: pct is inverted, since the raw pct measures the visually-left pane (panel 2)', () => {
    expect(dividerDragWidth(35, true)).toBe(65);
  });

  it('clamps below the 20% minimum', () => {
    expect(dividerDragWidth(5, false)).toBe(20);
    expect(dividerDragWidth(95, true)).toBe(20);
  });

  it('clamps above the 80% maximum', () => {
    expect(dividerDragWidth(95, false)).toBe(80);
    expect(dividerDragWidth(5, true)).toBe(80);
  });
});
