import { useEffect, useState } from 'react';

/** Dev-server middleware from `vite.config.ts`; absent in a production build. */
const BRANCH_ENDPOINT = '/__branch';

/**
 * The branch the working tree is on right now, for the header marker in dev.
 *
 * Reads it from the dev server rather than a build-time constant: `define`
 * substitutions are fixed when the Vite config loads, so a `git checkout`
 * afterwards left the header naming the old branch until the server was
 * restarted — precisely when switching branches is what you are doing (B-05).
 *
 * Re-read on window focus, because the checkout happens in a terminal and the
 * browser is what you come back to. Empty string outside dev, or whenever the
 * endpoint is not there (a built app served statically).
 */
export function useGitBranch(): string {
  const [branch, setBranch] = useState('');

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    let cancelled = false;

    const load = () => {
      fetch(BRANCH_ENDPOINT, { cache: 'no-store' })
        .then((res) => (res.ok ? res.text() : ''))
        .then((text) => { if (!cancelled) setBranch(text.trim()); })
        // A missing endpoint is not an error worth surfacing — the marker just
        // stays hidden.
        .catch(() => { if (!cancelled) setBranch(''); });
    };

    load();
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', load);
    };
  }, []);

  return branch;
}
