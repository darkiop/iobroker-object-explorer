import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import { useGitBranch } from './useGitBranch';

function Probe() {
  return <div data-testid="branch">{useGitBranch()}</div>;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockBranch(...responses: string[]) {
  const fetchMock = vi.fn(() => {
    const body = responses.length > 1 ? responses.shift()! : responses[0];
    return Promise.resolve({ ok: true, text: () => Promise.resolve(body) } as Response);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// B-05: the branch used to be a build-time `define`, so it froze on whatever
// was checked out when the dev server started — the display was wrong exactly
// while switching branches.
describe('useGitBranch', () => {
  it('reads the branch from the dev server', async () => {
    mockBranch('feat/object-drawer\n');
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('branch').textContent).toBe('feat/object-drawer'));
  });

  it('re-reads it when the window regains focus, so a checkout shows up', async () => {
    mockBranch('master\n', 'feat/next\n');
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('branch').textContent).toBe('master'));

    // The checkout happens in a terminal; coming back to the browser is the
    // moment to notice it.
    await act(async () => { window.dispatchEvent(new Event('focus')); });

    await waitFor(() => expect(screen.getByTestId('branch').textContent).toBe('feat/next'));
  });

  it('stays empty when the endpoint is missing', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, text: () => Promise.resolve('') } as Response)));
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('branch').textContent).toBe(''));
  });

  it('stays empty when the request fails outright', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('branch').textContent).toBe(''));
  });
});
