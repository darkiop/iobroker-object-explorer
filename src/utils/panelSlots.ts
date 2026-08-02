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
 *
 * None of this applies to the full-screen dialog surface (`editorAsModal`):
 * it renders through a portal on top of everything, so both panes keep their
 * normal layout underneath it.
 */
export interface PanelSlotInput {
  editorOpen: boolean;
  panel2Open: boolean;
  activePanelIdx: number;
  /** The dialog surface is an overlay, not a layout column — it never steals
   *  space from a pane, so neither pane should be hidden on its account. */
  editorAsModal: boolean;
}

export interface PanelSlotClasses {
  panel1: string;
  panel2: string;
}

const VISIBLE = 'max-md:hidden';

export function panelSlotClasses({ editorOpen, panel2Open, activePanelIdx, editorAsModal }: PanelSlotInput): PanelSlotClasses {
  if (!editorOpen || editorAsModal) return { panel1: '', panel2: '' };
  if (!panel2Open) return { panel1: VISIBLE, panel2: '' };
  return activePanelIdx === 1
    ? { panel1: 'hidden', panel2: VISIBLE }
    : { panel1: VISIBLE, panel2: 'hidden' };
}
