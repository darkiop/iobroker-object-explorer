import { describe, it, expect } from 'vitest';
import { panelSlotClasses } from './panelSlots';

describe('panelSlotClasses', () => {
  it('leaves both panes in place when the drawer is closed', () => {
    const r = panelSlotClasses({ drawerOpen: false, panel2Open: true, activePanelIdx: 0 });
    expect(r).toEqual({ panel1: '', panel2: '' });
  });

  it('hides panel 2 when the drawer is open and panel 1 is active', () => {
    const r = panelSlotClasses({ drawerOpen: true, panel2Open: true, activePanelIdx: 0 });
    expect(r).toEqual({ panel1: 'order-1 max-md:hidden', panel2: 'hidden' });
  });

  it('moves panel 2 into the left slot when it is the active one', () => {
    const r = panelSlotClasses({ drawerOpen: true, panel2Open: true, activePanelIdx: 1 });
    expect(r).toEqual({ panel1: 'hidden', panel2: 'order-1 max-md:hidden' });
  });

  it('ignores activePanelIdx when there is no second pane', () => {
    const r = panelSlotClasses({ drawerOpen: true, panel2Open: false, activePanelIdx: 1 });
    expect(r).toEqual({ panel1: 'order-1 max-md:hidden', panel2: '' });
  });
});
