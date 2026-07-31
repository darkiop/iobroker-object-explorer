/**
 * Which Tailwind slot classes each pane container gets.
 *
 * The drawer always sits on the right. With it open only one list is visible:
 * the active one, moved into the left slot via `order-1` while the other gets
 * `hidden`. Both stay mounted — unmounting a StateList loses its column widths,
 * scroll position and focusedId.
 *
 * Below the `md` breakpoint (768 px, the same threshold Layout.tsx uses for
 * `isMobile`) even the surviving list steps aside: a table and an editor side
 * by side on a phone are both unreadable.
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

const VISIBLE = 'order-1 max-md:hidden';

export function panelSlotClasses({ drawerOpen, panel2Open, activePanelIdx }: PanelSlotInput): PanelSlotClasses {
  if (!drawerOpen) return { panel1: '', panel2: '' };
  if (!panel2Open) return { panel1: VISIBLE, panel2: '' };
  return activePanelIdx === 1
    ? { panel1: 'hidden', panel2: VISIBLE }
    : { panel1: VISIBLE, panel2: 'hidden' };
}
