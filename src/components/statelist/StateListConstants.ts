export const TYPE_OPTIONS = ['number', 'string', 'boolean', 'array', 'object', 'mixed', 'json', 'file'] as const;
export const TS_RANGE_PREFIX = 'range:';
export const TS_RANGE_SEP = '|~|';
export const DEL_COL_WIDTH = 32;
export const VIRTUAL_ROW_HEIGHT = 37;
export const VIRTUAL_OVERSCAN = 10;
export const VIRTUALIZE_THRESHOLD = 120;

/** Column refit (B-21): ignore width changes below this, so the scrollbar
 *  appearing or disappearing after a fit cannot feed back into another fit. */
export const REFIT_MIN_DELTA_PX = 8;
/** Trailing debounce for the same refit — a divider drag resizes the container
 *  every frame, and each fit writes localStorage. */
export const REFIT_DEBOUNCE_MS = 120;
