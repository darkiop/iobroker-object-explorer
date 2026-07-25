import { createContext, useContext, type ReactNode } from 'react';
import type { SortKey } from '../components/statelist/StateListColumns';

export interface PanelContextValue {
  /** Which panel this context belongs to. 1 is the primary panel. */
  panelId: 1 | 2;
  colFilters: Partial<Record<SortKey, string>>;
  handleColFilterChange: (filters: Partial<Record<SortKey, string>>) => void;
  pattern: string;
  /** Sets this panel's search pattern. Panel 1 delegates to FilterContext. */
  handleSearch: (pattern: string) => void;
  treeFilter: string | null;
  handleClearTreeFilter: () => void;
  sidebarToggleSeq: number;
  fulltextEnabled: boolean;
  handleTreeScope: (prefix: string) => void;
  resetAllFilters: () => void;
}

const PanelContext = createContext<PanelContextValue | null>(null);

export function PanelContextProvider({
  value,
  children,
}: {
  value: PanelContextValue;
  children: ReactNode;
}) {
  return <PanelContext.Provider value={value}>{children}</PanelContext.Provider>;
}

export function usePanelContext(): PanelContextValue {
  const ctx = useContext(PanelContext);
  if (!ctx) throw new Error('usePanelContext must be used inside PanelContextProvider');
  return ctx;
}
