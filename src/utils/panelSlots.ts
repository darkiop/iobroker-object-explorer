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

export interface PanelOrder {
  panel1: number;
  divider: number;
  panel2: number;
}

/**
 * Flex `order` values for the two panes and the divider between them, so
 * swapping which side each pane renders on is a pure style flip — no change
 * to prop wiring, PanelContext, or DOM/JSX source order.
 *
 * Values are negative so the `ObjectDrawer` — a flex sibling rendered after
 * both panes in the same container, with no `order` of its own (implicit
 * `0`) — always sorts last, regardless of `panelsSwapped` and regardless of
 * whether the divider is even rendered (the drawer-coexists-with-dual-pane
 * case described in CLAUDE.md's "Object editor surface" section).
 */
export function panelOrderStyles(panelsSwapped: boolean): PanelOrder {
  return panelsSwapped
    ? { panel1: -1, divider: -2, panel2: -3 }
    : { panel1: -3, divider: -2, panel2: -1 };
}

/**
 * Converts a divider-drag mouse position (`pct`: percent of the pane
 * container's width, measured from its left edge) into Panel 1's width
 * percentage, then clamps to the allowed [20, 80] range.
 *
 * `pct` always measures the visually-left pane. When panels are swapped,
 * that's Panel 2, so Panel 1's width is the remainder.
 */
export function dividerDragWidth(pct: number, panelsSwapped: boolean): number {
  const width = panelsSwapped ? 100 - pct : pct;
  return Math.min(80, Math.max(20, width));
}
