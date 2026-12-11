import { useState, useMemo, useCallback, useRef, useEffect } from 'react';

/** Subset of the recharts chart-event state object used in pan/click handlers. */
type ChartMouseState = {
  activeTooltipIndex?: number | string | null;
  activePayload?: ReadonlyArray<{ payload?: unknown }>;
};

type CompareTooltipPoint = { ts: number; val?: number; valComp?: number };
type CompareTooltipProps = { active?: boolean; payload?: ReadonlyArray<{ payload?: CompareTooltipPoint }> };
import { useTheme } from '../../context/ThemeContext';
import {
  ComposedChart,
  Line,
  BarChart,
  Bar,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Brush,
  ReferenceDot,
} from 'recharts';
import { Trash2, CircleDot, Download, ChevronDown, ChevronRight, Table2, BarChart2 } from 'lucide-react';
import { useHistory, useDeleteHistory } from '../../hooks/useStates';
import type { HistoryOptions } from '../../types/iobroker';
import {
  ExtraSeries, SERIES_COLORS, ChartType, ViewMode, CompareOffset, ConfirmAction,
  CHART_TYPES, PRESETS, AGGREGATES, COMPARE_OFFSETS,
  toLocalDatetime, formatTime, formatTooltipTime, formatTableValue, makeAxes,
} from './HistoryChartUtils';

export type { ExtraSeries };

interface HistoryChartProps {
  stateId: string;
  unit?: string;
  fillHeight?: boolean;
  extraSeries?: ExtraSeries[];
  settingsCollapsible?: boolean;
  language?: 'en' | 'de';
  dateFormat?: 'de' | 'us' | 'iso';
  statsAction?: React.ReactNode;
}

function ConfirmDialog({ message, onConfirm, onCancel, isPending, language = 'en' }: {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  isPending: boolean;
  language?: 'en' | 'de';
}) {
  const isEn = language === 'en';
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/50 rounded-lg">
      <div className="bg-white border border-gray-200 rounded-lg p-4 max-w-sm mx-4 shadow-xl dark:bg-gray-800 dark:border-gray-600">
        <p className="text-gray-800 dark:text-gray-200 text-sm mb-4">{message}</p>
        <div className="flex gap-2 justify-end">
          <button
            onClick={onCancel}
            disabled={isPending}
            className="px-3 py-1.5 text-xs rounded bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:opacity-50 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
          >
            {isEn ? 'Cancel' : 'Abbrechen'}
          </button>
          <button
            onClick={onConfirm}
            disabled={isPending}
            className="px-3 py-1.5 text-xs rounded bg-red-600 text-white hover:bg-red-500 disabled:opacity-50"
          >
            {isPending ? (isEn ? 'Deleting...' : 'Löschen...') : (isEn ? 'Delete' : 'Löschen')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function HistoryChart({ stateId, unit, fillHeight = false, extraSeries, settingsCollapsible = false, language = 'en', dateFormat = 'de', statsAction }: HistoryChartProps) {
  const isEn = language === 'en';
  const { dark } = useTheme();
  const axes = makeAxes(dark, isEn, dateFormat);
  const chartContainerRef = useRef<HTMLDivElement>(null);
  // A relative range needs a "now" to hang off. Stamped where the range is
  // actually chosen and carried alongside it, so the two can never drift:
  // deriving it in render would be an impure `Date.now()` call, and it would
  // also re-anchor the window on any unrelated re-render, silently re-keying
  // the history query. Kept in one state object so a preset click updates both.
  const [range, setRange] = useState<{ ms: number | null; anchor: number }>(
    () => ({ ms: 24 * 60 * 60 * 1000, anchor: Date.now() })
  );
  const rangeMs = range.ms;
  const setRangeMs = useCallback((ms: number | null) => setRange({ ms, anchor: Date.now() }), []);
  const [customStart, setCustomStart] = useState(() => toLocalDatetime(Date.now() - 24 * 60 * 60 * 1000));
  const [customEnd, setCustomEnd] = useState(() => toLocalDatetime(Date.now()));
  const [aggregate, setAggregate] = useState<HistoryOptions['aggregate']>('none');
  const [chartType, setChartType] = useState<ChartType>('line');
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [deleteMode, setDeleteMode] = useState(false);
  const [showDots, setShowDots] = useState(false);
  const [compareOffset, setCompareOffset] = useState<CompareOffset>(null);
  const [settingsOpen, setSettingsOpen] = useState(!settingsCollapsible);
  const [viewMode, setViewMode] = useState<ViewMode>('chart');
  const [viewWindow, setViewWindow] = useState<{ start: number; end: number } | null>(null);
  const [panDrag, setPanDrag] = useState<{ anchorIdx: number; start: number; end: number } | null>(null);
  const [tablePage, setTablePage] = useState(0);
  const [highlightPoint, setHighlightPoint] = useState<{ ts: number; val: number } | null>(null);

  const { deleteEntry, deleteRange, deleteAll } = useDeleteHistory();
  const isPending = deleteEntry.isPending || deleteRange.isPending || deleteAll.isPending;

  const options = useMemo<HistoryOptions>(() => {
    if (range.ms !== null) {
      // Request enough points to cover the full range at up to 1 sample/5s, capped at 5000
      const count = Math.min(Math.ceil(range.ms / 5000), 5000);
      return { start: range.anchor - range.ms, end: range.anchor, count, aggregate };
    }
    return {
      start: new Date(customStart).getTime(),
      end: new Date(customEnd).getTime(),
      count: 500,
      aggregate,
    };
  }, [range, customStart, customEnd, aggregate]);

  const compareOptions = useMemo<HistoryOptions | null>(() => {
    if (!compareOffset) return null;
    const offsetMs = compareOffset === '1w' ? 7 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000;
    return { ...options, start: options.start - offsetMs, end: options.end - offsetMs };
  }, [options, compareOffset]);

  const effectiveRangeMs = options.end - options.start;

  const { data, isLoading, isError } = useHistory(stateId, options);
  const { data: compareData } = useHistory(stateId, compareOptions);

  // Extra series — always exactly 4 hook calls (React hooks rule)
  const es = extraSeries ?? [];
  const { data: ed0 } = useHistory(es[0]?.id ?? null, options);
  const { data: ed1 } = useHistory(es[1]?.id ?? null, options);
  const { data: ed2 } = useHistory(es[2]?.id ?? null, options);
  const { data: ed3 } = useHistory(es[3]?.id ?? null, options);
  const hasMultiSeries = es.length > 0;

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.map((e) => ({ ts: e.ts, val: e.val }));
  }, [data]);

  const stats = useMemo(() => {
    const nums = chartData.map(p => p.val).filter((v): v is number => typeof v === 'number');
    if (nums.length === 0) return null;
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
    const last = nums[nums.length - 1];
    return { min, max, avg, last, count: nums.length };
  }, [chartData]);

  const highlightPoints = useMemo(() => {
    if (!stats || chartData.length === 0) return { min: null, max: null, last: null };
    const minEntry = chartData.find(p => p.val === stats.min);
    const maxEntry = chartData.find(p => p.val === stats.max);
    const lastEntry = chartData[chartData.length - 1];
    return {
      min: minEntry ?? null,
      max: maxEntry ?? null,
      last: lastEntry ?? null,
    };
  }, [stats, chartData]);

  const mergedChartData = useMemo(() => {
    if (!compareData || !compareOffset) return chartData.map(p => ({ ts: p.ts, val: p.val, valComp: undefined as number | undefined }));
    const offsetMs = compareOffset === '1w' ? 7 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000;
    const currentMap = new Map(chartData.map(p => [p.ts, p.val]));
    const compMap = new Map(compareData.map(e => [e.ts + offsetMs, e.val]));
    const allTs = new Set([...currentMap.keys(), ...compMap.keys()]);
    return [...allTs].sort((a, b) => a - b).map(ts => ({
      ts,
      val: currentMap.get(ts),
      valComp: compMap.get(ts),
    }));
  }, [chartData, compareData, compareOffset]);

  const multiChartData = useMemo(() => {
    if (!hasMultiSeries) return null;
    const extraDataArrays = [ed0, ed1, ed2, ed3].slice(0, es.length)
      // A null val stays null (written with no value); anything else unusable
      // becomes undefined, same as a timestamp this series has no row for.
      // formatTableValue() renders the two differently.
      .map(d => (d ?? []).map(e => ({ ts: e.ts, val: typeof e.val === 'number' ? e.val : (e.val === null ? null : undefined) as number | null | undefined })));
    const allSeries = [chartData, ...extraDataArrays];
    const maps = allSeries.map(s => new Map(s.map(p => [p.ts, p.val])));
    const allTs = new Set(allSeries.flatMap(s => s.map(p => p.ts)));
    const keys = ['val', 'v1', 'v2', 'v3', 'v4'];
    return [...allTs].sort((a, b) => a - b).map(ts => {
      const row: Record<string, unknown> = { ts };
      maps.forEach((m, i) => { row[keys[i]] = m.get(ts); });
      return row;
    });
  }, [hasMultiSeries, chartData, ed0, ed1, ed2, ed3, es.length]);

  const activeChartData = useMemo(() => {
    if (hasMultiSeries && multiChartData) return multiChartData as Array<{ ts: number }>;
    return (compareOffset ? mergedChartData : chartData) as Array<{ ts: number }>;
  }, [hasMultiSeries, multiChartData, compareOffset, mergedChartData, chartData]);

  const maxIndex = activeChartData.length - 1;

  // New data means the table's paging and the zoom window both start over.
  const [seenData, setSeenData] = useState({ data, multiChartData });
  if (seenData.data !== data || seenData.multiChartData !== multiChartData) {
    setSeenData({ data, multiChartData });
    setTablePage(0);
  }

  const [seenWindowInputs, setSeenWindowInputs] = useState({ options, maxIndex });
  if (seenWindowInputs.options !== options || seenWindowInputs.maxIndex !== maxIndex) {
    setSeenWindowInputs({ options, maxIndex });
    setViewWindow(activeChartData.length <= 1 ? null : { start: 0, end: maxIndex });
  }

  // ResponsiveContainer measures its parent on first paint. Inside a modal the
  // panel has no size yet then, so the first measurement is -1 and Recharts logs
  // "The width(-1) and height(-1) of chart should be greater than 0". Gate the
  // chart on a real measured width instead of rendering it before layout. B-07.
  const [containerWidth, setContainerWidth] = useState(0);
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;
    const measure = () => setContainerWidth(el.clientWidth);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(el);
    else window.addEventListener('resize', measure);
    return () => {
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', measure);
    };
  }, [isLoading, isError, chartData.length, viewMode]);

  const xDomain = useMemo<[number, number] | undefined>(() => {
    if (!viewWindow || activeChartData.length === 0) return undefined;
    const startTs = activeChartData[viewWindow.start]?.ts;
    const endTs = activeChartData[viewWindow.end]?.ts;
    if (typeof startTs !== 'number' || typeof endTs !== 'number') return undefined;
    return [startTs, endTs];
  }, [activeChartData, viewWindow]);

  function clampWindow(start: number, end: number) {
    const total = activeChartData.length;
    if (total <= 1) return { start: 0, end: 0 };
    const size = Math.max(2, end - start + 1);
    let nextStart = Math.max(0, Math.min(start, total - size));
    let nextEnd = nextStart + size - 1;
    if (nextEnd >= total) {
      nextEnd = total - 1;
      nextStart = Math.max(0, nextEnd - size + 1);
    }
    return { start: nextStart, end: nextEnd };
  }

  function zoomWithWheel(e: React.WheelEvent<HTMLDivElement>) {
    if (deleteMode || activeChartData.length < 3) return;
    e.preventDefault();
    const current = viewWindow ?? { start: 0, end: maxIndex };
    const currentSize = current.end - current.start + 1;
    const zoomIn = e.deltaY < 0;
    const targetSize = zoomIn
      ? Math.max(10, Math.floor(currentSize * 0.8))
      : Math.min(activeChartData.length, Math.ceil(currentSize * 1.25));
    if (targetSize === currentSize) return;
    const center = Math.floor((current.start + current.end) / 2);
    const next = clampWindow(center - Math.floor(targetSize / 2), center + Math.ceil(targetSize / 2) - 1);
    setViewWindow(next);
  }

  function handlePanStart(state: ChartMouseState) {
    if (deleteMode || !viewWindow) return;
    const idx = state?.activeTooltipIndex;
    if (typeof idx !== 'number') return;
    setPanDrag({ anchorIdx: idx, start: viewWindow.start, end: viewWindow.end });
  }

  function handlePanMove(state: ChartMouseState) {
    if (!panDrag || deleteMode) return;
    const idx = state?.activeTooltipIndex;
    if (typeof idx !== 'number') return;
    const delta = panDrag.anchorIdx - idx;
    setViewWindow(clampWindow(panDrag.start + delta, panDrag.end + delta));
  }

  function handlePanEnd() {
    if (panDrag) setPanDrag(null);
  }

  // Plain function like its siblings above: the only consumers are three
  // Recharts `onClick` props in this component's own JSX, none of them gated on
  // reference identity, and the manual deps here were the one thing stopping
  // the compiler from memoizing the component as a whole.
  function handleChartClick(state: ChartMouseState) {
    if (!deleteMode || !state) return;
    // Recharts v3: activePayload oder activeTooltipIndex nutzen
    const payload = state.activePayload?.[0]?.payload as { ts?: number; val?: number } | undefined;
    if (payload && payload.ts !== undefined && payload.val !== undefined) {
      setConfirmAction({ type: 'entry', ts: payload.ts, val: payload.val });
      return;
    }
    // Fallback: via activeTooltipIndex
    const idx = state.activeTooltipIndex;
    if (typeof idx === 'number' && chartData[idx]) {
      const point = chartData[idx];
      setConfirmAction({ type: 'entry', ts: point.ts, val: point.val });
    }
  }

  function handleConfirm() {
    if (!confirmAction) return;
    const onDone = () => setConfirmAction(null);
    if (confirmAction.type === 'entry') {
      deleteEntry.mutate({ id: stateId, ts: confirmAction.ts }, { onSuccess: onDone });
    } else if (confirmAction.type === 'range') {
      deleteRange.mutate({ id: stateId, start: confirmAction.start, end: confirmAction.end }, { onSuccess: onDone });
    } else {
      deleteAll.mutate({ id: stateId }, { onSuccess: onDone });
    }
  }

  function getConfirmMessage(): string {
    if (!confirmAction) return '';
    if (confirmAction.type === 'entry') {
      return isEn
        ? `Delete value ${confirmAction.val}${unit ? ' ' + unit : ''} from ${formatTooltipTime(confirmAction.ts, dateFormat)}?`
        : `Wert ${confirmAction.val}${unit ? ' ' + unit : ''} vom ${formatTooltipTime(confirmAction.ts, dateFormat)} löschen?`;
    }
    if (confirmAction.type === 'range') {
      return isEn
        ? `Delete all data from ${formatTooltipTime(confirmAction.start, dateFormat)} to ${formatTooltipTime(confirmAction.end, dateFormat)}?`
        : `Alle Daten von ${formatTooltipTime(confirmAction.start, dateFormat)} bis ${formatTooltipTime(confirmAction.end, dateFormat)} löschen?`;
    }
    return isEn
      ? 'Delete all history data for this datapoint permanently?'
      : 'Alle History-Daten für diesen Datenpunkt unwiderruflich löschen?';
  }

  function handleExportCsv() {
    const rows: string[] = [];
    if (hasMultiSeries && multiChartData) {
      const seriesMeta = [
        { key: 'val', label: stateId.split('.').slice(-2).join('.'), unit },
        ...es.map((s, i) => ({ key: `v${i + 1}`, label: s.label, unit: s.unit })),
      ];
      rows.push(['timestamp', ...seriesMeta.map(s => s.unit ? `${s.label} (${s.unit})` : s.label)].join(','));
      for (const row of multiChartData as Array<Record<string, unknown>>) {
        rows.push([
          new Date(row.ts as number).toISOString(),
          ...seriesMeta.map(s => row[s.key] != null ? String(row[s.key]) : ''),
        ].join(','));
      }
    } else if (compareOffset) {
      const valueHeader = unit ? `value (${unit})` : 'value';
      rows.push(`timestamp,${valueHeader},compare`);
      for (const row of mergedChartData) {
        rows.push([
          new Date(row.ts).toISOString(),
          row.val != null ? String(row.val) : '',
          row.valComp != null ? String(row.valComp) : '',
        ].join(','));
      }
    } else {
      const valueHeader = unit ? `value (${unit})` : 'value';
      rows.push(`timestamp,${valueHeader}`);
      for (const entry of data ?? []) {
        rows.push(`${new Date(entry.ts).toISOString()},${String(entry.val)}`);
      }
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = `${stateId}_history.csv`;
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleExportPng() {
    const container = chartContainerRef.current;
    if (!container) return;
    const svg = container.querySelector('svg');
    if (!svg) return;

    const svgData = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = svg.clientWidth || 800;
      canvas.height = svg.clientHeight || 300;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = dark ? '#111827' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const link = document.createElement('a');
      link.download = `${stateId}_history.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    img.src = url;
  }

  const dotProps = deleteMode
    ? { r: 3, fill: '#ef4444', stroke: '#991b1b', strokeWidth: 1, cursor: 'pointer' as const }
    : showDots
      ? { r: 2.5, fill: '#3b82f6', stroke: '#1d4ed8', strokeWidth: 1 }
      : { r: 0 };
  const activeDotProps = deleteMode
    ? { r: 6, fill: '#ef4444', stroke: '#fca5a5', strokeWidth: 2 }
    : { r: 5, fill: '#3b82f6', stroke: '#93c5fd', strokeWidth: 2 };

  function renderChart() {
    const xProps = axes.xAxis(effectiveRangeMs);
    const yProps = axes.yAxis(unit);
    const compareOffsetMs = compareOffset === '1w' ? 7 * 24 * 60 * 60 * 1000 : compareOffset === '1m' ? 30 * 24 * 60 * 60 * 1000 : undefined;
    const tooltipProps = axes.tooltip(unit, !!compareOffset, compareOffsetMs);

    const compareTooltipContent = compareOffset ? ({ active, payload }: CompareTooltipProps) => {
      if (!active || !payload?.length) return null;
      const point = payload[0]?.payload as { ts: number; val?: number; valComp?: number } | undefined;
      if (!point) return null;
      const fmt = (v: number | undefined) => v !== undefined ? (unit ? `${v} ${unit}` : String(v)) : '—';
      const todayTime = formatTooltipTime(point.ts, dateFormat);
      const compareTime = compareOffsetMs ? formatTooltipTime(point.ts - compareOffsetMs, dateFormat) : '';
      return (
        <div style={{ backgroundColor: dark ? '#1f2937' : '#ffffff', border: `1px solid ${dark ? '#374151' : '#e5e7eb'}`, borderRadius: 6, padding: '8px 12px', fontSize: 12 }}>
          <div style={{ color: '#3b82f6', marginBottom: 4 }}>
            <span style={{ color: dark ? '#9ca3af' : '#6b7280' }}>{isEn ? 'Today' : 'Heute'} </span>{todayTime}: <strong>{fmt(point.val)}</strong>
          </div>
          <div style={{ color: '#f97316' }}>
            <span style={{ color: dark ? '#9ca3af' : '#6b7280' }}>{isEn ? 'Compare' : 'Vergleich'} </span>{compareTime}: <strong>{fmt(point.valComp)}</strong>
          </div>
        </div>
      );
    } : undefined;
    const data = (compareOffset ? mergedChartData : chartData) as { ts: number; val: number }[];
    const xPropsWithZoom = {
      ...xProps,
      domain: xDomain ?? xProps.domain,
    };
    const brush = activeChartData.length > 20 ? (
      <Brush
        dataKey="ts"
        height={18}
        stroke="#3b82f6"
        fill={dark ? '#1f2937' : '#f9fafb'}
        travellerWidth={8}
        tickFormatter={(ts: number) => formatTime(ts, effectiveRangeMs, dateFormat)}
        startIndex={viewWindow?.start ?? 0}
        endIndex={viewWindow?.end ?? maxIndex}
        onChange={(range) => {
          const startIndex = range?.startIndex ?? 0;
          const endIndex = range?.endIndex ?? maxIndex;
          setViewWindow(clampWindow(startIndex, endIndex));
        }}
      />
    ) : null;

    const refDot = highlightPoint ? (
      <ReferenceDot
        x={highlightPoint.ts}
        y={highlightPoint.val}
        r={7}
        fill="#facc15"
        stroke="#78350f"
        strokeWidth={2}
        ifOverflow="visible"
      />
    ) : null;

    // Multi-series mode: ComposedChart with one Line per series
    if (hasMultiSeries && multiChartData) {
      const seriesMeta = [
        { key: 'val', label: stateId.split('.').slice(-2).join('.'), unit, color: SERIES_COLORS[0] },
        ...es.map((s, i) => ({ key: `v${i + 1}`, label: s.label, unit: s.unit, color: SERIES_COLORS[i + 1] ?? '#6b7280' })),
      ];
      return (
        <ComposedChart
          data={multiChartData}
          onMouseDown={handlePanStart}
          onMouseMove={handlePanMove}
          onMouseUp={handlePanEnd}
          onMouseLeave={handlePanEnd}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={axes.gridStroke} />
          <XAxis {...xPropsWithZoom} />
          <YAxis {...yProps} />
          <Tooltip
            contentStyle={{ backgroundColor: dark ? '#1f2937' : '#ffffff', border: `1px solid ${dark ? '#374151' : '#e5e7eb'}`, borderRadius: 6 }}
            labelStyle={{ color: dark ? '#9ca3af' : '#6b7280' }}
            labelFormatter={(ts: unknown) => formatTooltipTime(ts as number, dateFormat)}
            formatter={(value: unknown, name: string | number | undefined) => {
              const s = seriesMeta.find(x => x.key === name);
              const v = value as number | undefined;
              return [s?.unit && v != null ? `${v} ${s.unit}` : (v ?? ''), s?.label ?? String(name ?? '')] as [string | number, string];
            }}
          />
          {seriesMeta.map(({ key, color }) => (
            <Line key={key} type="monotone" dataKey={key} stroke={color} strokeWidth={1.5} dot={false} activeDot={{ r: 4 }} connectNulls={false} />
          ))}
          {refDot}
          {brush}
        </ComposedChart>
      );
    }

    if (chartType === 'bar') {
      return (
        <BarChart
          data={data}
          onClick={handleChartClick}
          onMouseDown={handlePanStart}
          onMouseMove={handlePanMove}
          onMouseUp={handlePanEnd}
          onMouseLeave={handlePanEnd}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={axes.gridStroke} />
          <XAxis {...xPropsWithZoom} />
          <YAxis {...yProps} />
          <Tooltip {...tooltipProps} />
          <Bar dataKey="val" fill={deleteMode ? '#ef4444' : '#3b82f6'} cursor={deleteMode ? 'pointer' : undefined} />
          {compareOffset && (
            <Bar dataKey="valComp" fill="#9ca3af" opacity={0.5} />
          )}
          {refDot}
          {brush}
        </BarChart>
      );
    }

    if (chartType === 'area') {
      return (
        <ComposedChart
          data={data}
          onClick={handleChartClick}
          onMouseDown={handlePanStart}
          onMouseMove={handlePanMove}
          onMouseUp={handlePanEnd}
          onMouseLeave={handlePanEnd}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={axes.gridStroke} />
          <XAxis {...xPropsWithZoom} />
          <YAxis {...yProps} />
          <Tooltip {...(compareTooltipContent ? { content: compareTooltipContent } : tooltipProps)} />
          <defs>
            <linearGradient id="valGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="val"
            stroke="#3b82f6"
            strokeWidth={1.5}
            fill="url(#valGradient)"
            dot={dotProps}
            activeDot={activeDotProps}
            connectNulls={!!compareOffset}
          />
          {compareOffset && (
            <Line
              type="monotone"
              dataKey="valComp"
              stroke="#f97316"
              strokeWidth={1.5}
              strokeDasharray="5 3"
              dot={false}
              activeDot={{ r: 4 }}
              connectNulls
            />
          )}
          {refDot}
          {brush}
        </ComposedChart>
      );
    }

    return (
      <ComposedChart
        data={data}
        onClick={handleChartClick}
        onMouseDown={handlePanStart}
        onMouseMove={handlePanMove}
        onMouseUp={handlePanEnd}
        onMouseLeave={handlePanEnd}
      >
        <CartesianGrid strokeDasharray="3 3" stroke={axes.gridStroke} />
        <XAxis {...xPropsWithZoom} />
        <YAxis {...yProps} />
        <Tooltip {...(compareTooltipContent ? { content: compareTooltipContent } : tooltipProps)} />
        <Line
          type="monotone"
          dataKey="val"
          stroke="#3b82f6"
          strokeWidth={1.5}
          dot={dotProps}
          activeDot={activeDotProps}
          connectNulls={!!compareOffset}
        />
        {compareOffset && (
          <Line
            type="monotone"
            dataKey="valComp"
            stroke="#f97316"
            strokeWidth={1.5}
            strokeDasharray="5 3"
            dot={false}
            activeDot={{ r: 4 }}
            connectNulls
          />
        )}
        {refDot}
        {brush}
      </ComposedChart>
    );
  }

  const TABLE_PAGE_SIZE = 50;

  function renderTablePagination(totalRows: number) {
    if (totalRows <= TABLE_PAGE_SIZE) return null;
    const totalPages = Math.ceil(totalRows / TABLE_PAGE_SIZE);
    const from = tablePage * TABLE_PAGE_SIZE + 1;
    const to = Math.min((tablePage + 1) * TABLE_PAGE_SIZE, totalRows);
    return (
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-gray-500 dark:text-gray-400 border-t border-gray-200 dark:border-gray-700 shrink-0">
        <button
          onClick={() => setTablePage(p => p - 1)}
          disabled={tablePage === 0}
          className="px-2 py-0.5 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {isEn ? '← Prev' : '← Zurück'}
        </button>
        <span>{isEn ? `${from}–${to} of ${totalRows}` : `${from}–${to} von ${totalRows}`}</span>
        <button
          onClick={() => setTablePage(p => p + 1)}
          disabled={tablePage >= totalPages - 1}
          className="px-2 py-0.5 rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          {isEn ? 'Next →' : 'Weiter →'}
        </button>
      </div>
    );
  }

  function renderTable() {
    if (hasMultiSeries && multiChartData) {
      const seriesMeta = [
        { key: 'val', label: stateId.split('.').slice(-2).join('.'), unit },
        ...es.map((s, i) => ({ key: `v${i + 1}`, label: s.label, unit: s.unit })),
      ];
      const rows = [...(multiChartData as Array<Record<string, unknown>>)].reverse();
      const pagination = renderTablePagination(rows.length);
      const pageRows = rows.slice(tablePage * TABLE_PAGE_SIZE, (tablePage + 1) * TABLE_PAGE_SIZE);
      return (
        <div className={`border border-gray-200 dark:border-gray-700 rounded flex flex-col ${fillHeight ? 'flex-1 min-h-0' : ''}`}>
          <div className={`overflow-auto ${fillHeight ? 'flex-1 min-h-0' : 'max-h-96'}`}>
            <table className="w-full text-xs font-mono border-collapse">
              <thead className="sticky top-0 bg-white dark:bg-gray-900 z-10">
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  <th className="text-left px-3 py-2 text-gray-500 dark:text-gray-400 font-medium whitespace-nowrap">
                    {isEn ? 'Timestamp' : 'Zeitstempel'}
                  </th>
                  {seriesMeta.map(s => (
                    <th key={s.key} className="text-right px-3 py-2 text-gray-500 dark:text-gray-400 font-medium whitespace-nowrap">
                      {s.label}{s.unit ? ` (${s.unit})` : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr key={String(row.ts)} className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                    <td className="px-3 py-1.5 text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {formatTooltipTime(row.ts as number, dateFormat)}
                    </td>
                    {seriesMeta.map(s => (
                      <td key={s.key} className="text-right px-3 py-1.5 text-gray-700 dark:text-gray-300">
                        {formatTableValue(row[s.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pagination}
        </div>
      );
    }

    const rows = [...(data ?? [])].reverse();
    const pagination = renderTablePagination(rows.length);
    const pageRows = rows.slice(tablePage * TABLE_PAGE_SIZE, (tablePage + 1) * TABLE_PAGE_SIZE);
    return (
      <div className={`border border-gray-200 dark:border-gray-700 rounded flex flex-col ${fillHeight ? 'flex-1 min-h-0' : ''}`}>
        <div className={`overflow-auto ${fillHeight ? 'flex-1 min-h-0' : 'max-h-96'}`}>
          <table className="w-full text-xs font-mono border-collapse">
            <thead className="sticky top-0 bg-white dark:bg-gray-900 z-10">
              <tr className="border-b border-gray-200 dark:border-gray-700">
                <th className="text-left px-3 py-2 text-gray-500 dark:text-gray-400 font-medium whitespace-nowrap">
                  {isEn ? 'Timestamp' : 'Zeitstempel'}
                </th>
                <th className="text-right px-3 py-2 text-gray-500 dark:text-gray-400 font-medium whitespace-nowrap">
                  {isEn ? 'Value' : 'Wert'}{unit ? ` (${unit})` : ''}
                </th>
                <th className="w-8 px-2 py-2" aria-hidden="true" />
              </tr>
            </thead>
            <tbody>
              {pageRows.map((entry) => (
                <tr
                  key={String(entry.ts)}
                  className={`group border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 ${deleteMode ? 'cursor-pointer hover:bg-red-50 dark:hover:bg-red-900/20' : ''}`}
                  onClick={deleteMode ? () => setConfirmAction({ type: 'entry', ts: entry.ts, val: entry.val }) : undefined}
                >
                  <td className="px-3 py-1.5 text-gray-500 dark:text-gray-400 whitespace-nowrap">
                    {formatTooltipTime(entry.ts, dateFormat)}
                  </td>
                  <td className={`text-right px-3 py-1.5 ${deleteMode ? 'text-red-500 dark:text-red-400' : 'text-gray-700 dark:text-gray-300'}`}>
                    {formatTableValue(entry.val, unit)}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmAction({ type: 'entry', ts: entry.ts, val: entry.val });
                      }}
                      title={isEn ? 'Delete this entry' : 'Diesen Eintrag löschen'}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-red-500 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-900/30 transition-opacity"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pagination}
      </div>
    );
  }

  return (
    <div className={`relative ${fillHeight ? 'h-full flex flex-col' : 'mt-4'}`}>
      {hasMultiSeries && (
        <div className="flex items-center gap-3 flex-wrap mb-2">
          {[
            { color: SERIES_COLORS[0], label: stateId.split('.').slice(-2).join('.'), unit },
            ...es.map((s, i) => ({ color: SERIES_COLORS[i + 1] ?? '#6b7280', label: s.label, unit: s.unit })),
          ].map(({ color, label, unit: u }) => (
            <span key={label} className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-400">
              <span className="inline-block w-5 border-t-2 rounded" style={{ borderColor: color }} />
              <span>{label}{u ? ` (${u})` : ''}</span>
            </span>
          ))}
        </div>
      )}

      {stats && !isLoading && (
        <div className="flex items-center gap-3 flex-wrap mb-6">
          {([
            { label: 'Min',   value: stats.min,   labelCls: 'text-blue-500 dark:text-blue-400',     valCls: 'text-blue-700 dark:text-blue-300',     bg: 'bg-blue-500/10 border border-blue-500/20',     hkey: 'min'  as const },
            { label: 'Max',   value: stats.max,   labelCls: 'text-red-500 dark:text-red-400',       valCls: 'text-red-700 dark:text-red-300',         bg: 'bg-red-500/10 border border-red-500/20',       hkey: 'max'  as const },
            { label: 'Avg',   value: stats.avg,   labelCls: 'text-violet-500 dark:text-violet-400', valCls: 'text-violet-700 dark:text-violet-300',   bg: 'bg-violet-500/10 border border-violet-500/20', hkey: null },
            { label: isEn ? 'Last' : 'Letzt', value: stats.last, labelCls: 'text-green-500 dark:text-green-400', valCls: 'text-green-700 dark:text-green-300', bg: 'bg-green-500/10 border border-green-500/20', hkey: 'last' as const },
          ] as { label: string; value: number; labelCls: string; valCls: string; bg: string; hkey: 'min' | 'max' | 'last' | null }[]).map(({ label, value, labelCls, valCls, bg, hkey }) => (
            <span
              key={label}
              className={`inline-flex flex-col items-center px-3 py-1 rounded-lg ${bg} ${hkey && highlightPoints[hkey] ? 'cursor-crosshair' : ''}`}
              title={hkey && highlightPoints[hkey] ? formatTooltipTime(highlightPoints[hkey]!.ts, dateFormat) : undefined}
              onMouseEnter={() => { if (hkey) setHighlightPoint(highlightPoints[hkey]); }}
              onMouseLeave={() => setHighlightPoint(null)}
            >
              <span className={`text-[10px] font-semibold uppercase tracking-widest ${labelCls}`}>{label}</span>
              <span className={`text-sm font-bold font-mono leading-tight ${valCls}`}>
                {Number.isInteger(value) ? value : value.toFixed(2)}
                {unit && <span className="text-xs font-normal ml-0.5 opacity-75">{unit}</span>}
              </span>
            </span>
          ))}
          <span className="text-xs text-gray-400 dark:text-gray-500">{stats.count} {isEn ? 'points' : 'Messpunkte'}</span>
          {statsAction && <span className="ml-auto">{statsAction}</span>}
        </div>
      )}

      <div className={`flex flex-col gap-2 mb-3 ${fillHeight ? 'shrink-0' : ''}`}>
        {settingsCollapsible && (
          <button
            onClick={() => setSettingsOpen((o) => !o)}
            className="flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors self-start"
          >
            {settingsOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {isEn ? 'Settings' : 'Einstellungen'}
            {!settingsOpen && (
              <span className="ml-0.5 font-semibold text-blue-500 dark:text-blue-400">
                · {rangeMs !== null ? (PRESETS.find((p) => p.ms === rangeMs)?.label ?? '?') : (isEn ? 'Manual' : 'Manuell')}
              </span>
            )}
          </button>
        )}
        {settingsOpen && <div className="flex flex-col gap-2">
          {/* Row 1: time range + view/chart type */}
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex gap-1">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => setRangeMs(p.ms)}
                  className={`h-7 px-2.5 text-xs rounded-full font-medium transition-colors ${
                    rangeMs === p.ms
                      ? 'bg-blue-600 text-white shadow-sm ring-1 ring-blue-500/50'
                      : 'bg-gray-100 text-gray-500 hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-700/60 dark:text-gray-400 dark:hover:bg-gray-600 dark:hover:text-gray-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
              <button
                onClick={() => {
                  setRangeMs(null);
                  setCustomStart(toLocalDatetime(options.start));
                  setCustomEnd(toLocalDatetime(options.end));
                }}
                className={`h-7 px-2.5 text-xs rounded-full font-medium transition-colors ${
                  rangeMs === null
                    ? 'bg-blue-600 text-white shadow-sm ring-1 ring-blue-500/50'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-700/60 dark:text-gray-400 dark:hover:bg-gray-600 dark:hover:text-gray-200'
                }`}
              >
                {isEn ? 'Manual' : 'Manuell'}
              </button>
            </div>
            <div className="flex gap-1 items-center flex-wrap">
              <div className="flex gap-1">
                <button
                  onClick={() => setViewMode('chart')}
                  className={`h-7 w-7 flex items-center justify-center rounded ${
                    viewMode === 'chart'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-200 text-gray-600 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                  }`}
                  title={isEn ? 'Chart view' : 'Diagrammansicht'}
                >
                  <BarChart2 size={13} />
                </button>
                <button
                  onClick={() => setViewMode('table')}
                  className={`h-7 w-7 flex items-center justify-center rounded ${
                    viewMode === 'table'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-200 text-gray-600 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                  }`}
                  title={isEn ? 'Table view' : 'Tabellenansicht'}
                >
                  <Table2 size={13} />
                </button>
              </div>
              {viewMode === 'chart' && (
                <div className="flex gap-1 pl-2 ml-1 border-l border-gray-200 dark:border-gray-700">
                  {CHART_TYPES.map((ct) => (
                    <button
                      key={ct.value}
                      onClick={() => setChartType(ct.value)}
                      className={`h-7 px-2 text-xs rounded ${
                        chartType === ct.value
                          ? 'bg-blue-600 text-white'
                          : 'bg-gray-200 text-gray-600 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                      }`}
                    >
                      {isEn ? ct.labelEn : ct.labelDe}
                    </button>
                  ))}
                  <button
                    onClick={() => setShowDots(!showDots)}
                    className={`h-7 w-7 flex items-center justify-center text-xs rounded ${
                      showDots
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-200 text-gray-600 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                    }`}
                    title={isEn ? 'Show data points' : 'Datenpunkte anzeigen'}
                  >
                    <CircleDot size={14} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Row 2: aggregate, compare, export — delete actions separated on the right */}
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={aggregate}
                onChange={(e) => setAggregate(e.target.value as HistoryOptions['aggregate'])}
                className="h-7 bg-gray-200 text-gray-700 text-xs rounded px-2 border border-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600"
              >
                {AGGREGATES.map((a) => (
                  <option key={a.value} value={a.value}>{isEn ? a.labelEn : a.labelDe}</option>
                ))}
              </select>
              <div className="flex items-center gap-1 pl-2 border-l border-gray-200 dark:border-gray-700">
                {COMPARE_OFFSETS.map((c) => (
                  <button
                    key={c.value}
                    onClick={() => setCompareOffset(compareOffset === c.value ? null : c.value)}
                    className={`h-7 px-2 text-xs rounded ${
                      compareOffset === c.value
                        ? 'bg-orange-500 text-white'
                        : 'bg-gray-200 text-gray-600 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                    }`}
                    title={isEn ? `Compare with ${c.labelEn}` : `Vergleich mit ${c.labelDe}`}
                  >
                    {isEn ? c.labelEn : c.labelDe}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 pl-2 border-l border-gray-200 dark:border-gray-700">
                <button
                  onClick={handleExportPng}
                  className="h-7 flex items-center gap-1 px-2 text-xs rounded bg-gray-200 text-gray-600 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
                  title={isEn ? 'Export chart as PNG' : 'Chart als PNG exportieren'}
                >
                  <Download size={12} />
                  PNG
                </button>
                <button
                  onClick={handleExportCsv}
                  disabled={!data || data.length === 0}
                  className="h-7 flex items-center gap-1 px-2 text-xs rounded bg-gray-200 text-gray-600 hover:bg-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
                  title={isEn ? 'Export data as CSV' : 'Daten als CSV exportieren'}
                >
                  <Download size={12} />
                  CSV
                </button>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setDeleteMode(!deleteMode)}
                className={`h-7 flex items-center gap-1 px-2 text-xs rounded ${
                  deleteMode
                    ? 'bg-red-600/30 text-red-300 border border-red-500/40'
                    : 'bg-gray-200 text-red-500 hover:bg-red-100 dark:bg-gray-700 dark:text-red-400 dark:hover:bg-red-900/30 dark:hover:text-red-300'
                }`}
                title={isEn ? 'Delete single value - click datapoint in chart' : 'Einzelwert löschen — Datenpunkt im Chart anklicken'}
              >
                <Trash2 size={12} />
                {isEn ? 'Single value' : 'Einzelwert'}
              </button>
              <button
                onClick={() => setConfirmAction({ type: 'range', start: options.start, end: options.end })}
                className="h-7 flex items-center gap-1 px-2 text-xs rounded bg-gray-200 text-red-500 hover:bg-red-100 dark:bg-gray-700 dark:text-red-400 dark:hover:bg-red-900/30 dark:hover:text-red-300"
                title={isEn ? 'Delete time range' : 'Zeitbereich löschen'}
              >
                <Trash2 size={12} />
                {isEn ? 'Time range' : 'Zeitbereich'}
              </button>
              <button
                onClick={() => setConfirmAction({ type: 'all' })}
                className="h-7 flex items-center gap-1 px-2 text-xs rounded bg-gray-200 text-red-500 hover:bg-red-100 dark:bg-gray-700 dark:text-red-400 dark:hover:bg-red-900/30 dark:hover:text-red-300"
                title={isEn ? 'Delete all history data' : 'Alle History-Daten löschen'}
              >
                <Trash2 size={12} />
                {isEn ? 'All' : 'Alle'}
              </button>
            </div>
          </div>
        </div>}
        {settingsOpen && rangeMs === null && (
          <div className="flex items-center gap-2">
            <label className="text-xs text-gray-400 dark:text-gray-500">{isEn ? 'From' : 'Von'}</label>
            <input
              type="datetime-local"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="bg-gray-200 text-gray-700 text-xs rounded px-2 py-1 border border-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600"
            />
            <label className="text-xs text-gray-400 dark:text-gray-500">{isEn ? 'To' : 'Bis'}</label>
            <input
              type="datetime-local"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="bg-gray-200 text-gray-700 text-xs rounded px-2 py-1 border border-gray-300 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600"
            />
          </div>
        )}
        {settingsOpen && compareOffset && (
          <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500">
            <span className="inline-block w-6 h-0.5 border-t-2 border-dashed border-orange-400" />
            <span>
              {isEn ? 'Compare' : 'Vergleich'}: {compareOffset === '1w' ? (isEn ? 'Previous week' : 'Vorwoche') : (isEn ? 'Previous month' : 'Vormonat')} {isEn ? '(orange dashed)' : '(orange gestrichelt)'}
            </span>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className={`flex items-center justify-center text-gray-400 dark:text-gray-500 text-sm ${fillHeight ? 'flex-1' : 'h-48'}`}>
          <svg className="animate-spin h-5 w-5 mr-2" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          {isEn ? 'Loading history data...' : 'Lade History-Daten...'}
        </div>
      ) : isError ? (
        <div className={`flex items-center justify-center text-red-400 text-sm ${fillHeight ? 'flex-1' : 'h-48'}`}>
          {isEn ? 'Error loading history data' : 'Fehler beim Laden der History-Daten'}
        </div>
      ) : chartData.length === 0 ? (
        <div className={`flex items-center justify-center text-gray-400 dark:text-gray-500 text-sm ${fillHeight ? 'flex-1' : 'h-48'}`}>
          {isEn ? 'No history data in selected range' : 'Keine History-Daten im Zeitraum gefunden'}
        </div>
      ) : viewMode === 'table' ? (
        renderTable()
      ) : (
        <div
          ref={chartContainerRef}
          onWheel={zoomWithWheel}
          className={`${fillHeight ? 'flex-1 min-h-0' : ''} ${deleteMode ? '' : 'cursor-grab active:cursor-grabbing'}`.trim()}
        >
          {containerWidth > 0 && (
            <ResponsiveContainer width="100%" height={fillHeight ? '100%' : 250}>
              {renderChart()}
            </ResponsiveContainer>
          )}
        </div>
      )}

      {confirmAction && (
        <ConfirmDialog
          message={getConfirmMessage()}
          onConfirm={handleConfirm}
          onCancel={() => setConfirmAction(null)}
          isPending={isPending}
          language={language}
        />
      )}
    </div>
  );
}
