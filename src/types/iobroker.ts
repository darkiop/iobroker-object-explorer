export interface IoBrokerState {
  val: unknown;
  ack: boolean;
  ts: number;
  q: number;
  from: string;
  user: string;
  lc: number;
  id: string;
  c?: string;
}

export interface IoBrokerObjectCommon {
  name: string | Record<string, string>;
  type?: string;
  role?: string;
  unit?: string;
  read?: boolean;
  write?: boolean;
  min?: number;
  max?: number;
  step?: number;
  // ioBroker also accepts `["off","on"]` (the index is the value) and
  // `"0:off;1:on"`. Read it through utils/commonStates.ts, never by indexing.
  states?: Record<string, string> | string[] | string;
  custom?: Record<string, { enabled?: boolean; [key: string]: unknown }>;
  desc?: string | Record<string, string>;
  members?: string[];
  smartName?: string | Record<string, string> | false;
  alias?: { id?: string | { read?: string; write?: string }; read?: string; write?: string };
  enabled?: boolean;
  supportCustoms?: boolean;
  source?: string;
  engineType?: string;
  icon?: string;
}

export interface IoBrokerObject {
  _id: string;
  type: string;
  common: IoBrokerObjectCommon;
  native: Record<string, unknown>;
  enums?: Record<string, string | Record<string, string>>;
  from?: string;
  user?: string;
  ts?: number;
}

export interface HistoryEntry {
  val: number;
  ts: number;
  ack?: boolean;
}

export interface HistoryOptions {
  start: number;
  end: number;
  count?: number;
  aggregate?: 'none' | 'average' | 'minmax' | 'min' | 'max';
}

export interface TreeNode {
  name: string;
  fullPath: string;
  children: Map<string, TreeNode>;
  isLeaf: boolean;
  count?: number;      // descendant states (leaf nodes)
  totalCount?: number; // descendant objects of all types
}
