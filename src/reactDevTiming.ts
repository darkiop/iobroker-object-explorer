/**
 * Turns off React 19.2's dev-only Performance Tracks instrumentation.
 *
 * React 19.2 emits a `performance.measure()` / `console.timeStamp()` per
 * component render to feed the "Components ⚛" track in the browser's
 * performance panel. The gate is only whether those two APIs exist — not
 * whether anything is recording — so the cost is paid on every render whether
 * or not anyone looks at it. With a virtualized table that is tens of thousands
 * of user-timing entries per second: the dev server turns sluggish and stalls
 * outright once the entry buffer has grown. React 18 had no equivalent, and the
 * production build carries none of this, which is why only `npm run dev` is
 * affected.
 *
 * Deleting `console.timeStamp` makes React's `supportsUserTiming` check fail and
 * takes the whole track out. Set `VITE_REACT_PERF_TRACKS=1` to keep it — the
 * track is genuinely useful when profiling renders, just not by default.
 *
 * This must stay the first import in `main.tsx`: react-dom reads the gate once,
 * while its module is first evaluated. React DevTools' own profiler tab and
 * `window.__OE_DEBUG__.commitStats` are unaffected — both hang off `<Profiler>`,
 * not off user timing.
 */
if (import.meta.env.DEV && !import.meta.env.VITE_REACT_PERF_TRACKS) {
  delete (console as Partial<Console>).timeStamp
}
