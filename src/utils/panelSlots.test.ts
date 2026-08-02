import { describe, it, expect } from 'vitest';
import { panelSlotClasses } from './panelSlots';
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
