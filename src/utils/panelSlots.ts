/**
 * Which Tailwind slot classes each pane container gets.
 *
 * The drawer always sits on the right. DOM order inside the pane container is
 * already `[panel 1][pane divider][panel 2][drawer divider][drawer]`, so both
 * panes precede the drawer without any `order` class — hiding the inactive
 * pane is enough to leave `[active panel][drawer]`. Both panes stay mounted
 * even when hidden — unmounting a StateList loses its column widths, scroll
 * position and focusedId.
 *
 * Below the `md` breakpoint (768 px, the same threshold Layout.tsx uses for
 * `isMobile`) even the surviving list steps aside: a table and an editor side
 * by side on a phone are both unreadable. That's the only reason the visible
 * pane still gets a class at all.
 */
export interface PanelSlotInput {
  drawerOpen: boolean;
  panel2Open: boolean;
  activePanelIdx: number;
}

export interface PanelSlotClasses {
  panel1: string;
  panel2: string;
}

const VISIBLE = 'max-md:hidden';

export function panelSlotClasses({ drawerOpen, panel2Open, activePanelIdx }: PanelSlotInput): PanelSlotClasses {
  if (!drawerOpen) return { panel1: '', panel2: '' };
  if (!panel2Open) return { panel1: VISIBLE, panel2: '' };
  return activePanelIdx === 1
    ? { panel1: 'hidden', panel2: VISIBLE }
    : { panel1: VISIBLE, panel2: 'hidden' };
}
