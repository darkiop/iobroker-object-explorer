/* eslint-disable */
/**
 * UI-freeze diagnostic probe.
 *
 * Paste into the DevTools console of the running app and let it sit until the
 * UI gets sluggish. Prints one table row every 30s plus a warning for every
 * main-thread block > 200ms.
 *
 * Stop with: __oeProbe.stop()
 */
(() => {
  const dbg = window.__OE_DEBUG__;
  if (!dbg) { console.error('window.__OE_DEBUG__ missing — build is older than the probe.'); return; }
  const qc = dbg.queryClient;
  const cache = qc.getQueryCache();
  const rt = dbg.realtimeStats;
  const commits = dbg.commitStats;

  // Deltas per sample window, so counters read as rates not lifetime totals.
  const prev = {};
  const delta = (obj, key) => {
    const k = obj === rt ? `rt.${key}` : `c.${key}`;
    const now = obj ? obj[key] : 0;
    const d = now - (prev[k] || 0);
    prev[k] = now;
    return d;
  };

  let cacheEvents = 0;
  const unsub = cache.subscribe(() => { cacheEvents++; });

  let blocked = 0;
  let blockedMs = 0;
  const po = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.duration < 200) continue;
      blocked++; blockedMs += e.duration;
      console.warn(`[probe] main thread blocked ${Math.round(e.duration)}ms`);
    }
  });
  try { po.observe({ entryTypes: ['longtask'] }); } catch { /* Firefox/Safari */ }

  const t0 = Date.now();
  const rows = [];

  function sample() {
    const qs = cache.getAll();
    const byRoot = {};
    let observers = 0;
    let valuesKeyChars = 0;
    for (const q of qs) {
      const root = Array.isArray(q.queryKey) ? q.queryKey.slice(0, 2).join('.') : String(q.queryKey);
      byRoot[root] = (byRoot[root] || 0) + 1;
      observers += q.observers.length;
      if (root === 'states.values') valuesKeyChars += q.queryHash.length;
    }
    const stateEv = delta(rt, 'stateEvents');
    const objEv = delta(rt, 'objectEvents');
    const stateMs = delta(rt, 'stateFlushMs');
    const objMs = delta(rt, 'objectFlushMs');
    const nCommits = delta(commits, 'commits');
    const commitMs = delta(commits, 'totalMs');

    const row = {
      minutes: +((Date.now() - t0) / 60000).toFixed(1),
      queries: qs.length,
      observers,
      statesDetail: byRoot['states.detail'] || 0,
      statesValues: byRoot['states.values'] || 0,
      objectsFiltered: byRoot['objects.filtered'] || 0,
      valuesKeyKB: Math.round(valuesKeyChars / 1024),
      cacheEventsPerSec: +(cacheEvents / 30).toFixed(1),
      // Where the time actually goes, per 30s window:
      stateEvPerSec: +(stateEv / 30).toFixed(1),
      objEvPerSec: +(objEv / 30).toFixed(1),
      stateFlushMs: Math.round(stateMs),
      objFlushMs: Math.round(objMs),
      reactCommits: nCommits,
      reactMs: Math.round(commitMs),
      reactMaxMs: commits ? Math.round(commits.maxMs) : null,
      heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
      longTasks200ms: blocked,
      blockedMs: Math.round(blockedMs),
    };
    if (commits) commits.maxMs = 0;
    cacheEvents = 0; blocked = 0; blockedMs = 0;
    rows.push(row);
    console.table(rows);
  }

  sample();
  const id = setInterval(sample, 30000);

  window.__oeProbe = {
    stop() { clearInterval(id); unsub(); po.disconnect(); console.log('[probe] stopped'); return rows; },
    rows,
    sample,
  };
  console.log('[probe] running — sample every 30s. __oeProbe.stop() to end.');
})();
