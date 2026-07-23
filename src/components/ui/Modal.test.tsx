import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Modal from './Modal';
import { __resetModalStack } from '../../hooks/useModalStack';

afterEach(() => { cleanup(); __resetModalStack(); });

describe('Modal', () => {
  it('renders children inside a labelled dialog', () => {
    render(
      <Modal onClose={() => {}} panelClassName="max-w-md" titleId="t">
        <h2 id="t">Title</h2>
        <p>Body</p>
      </Modal>
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('t');
    expect(screen.getByText('Body')).toBeTruthy();
  });

  it('calls onClose when the backdrop is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Modal onClose={onClose} panelClassName="max-w-md"><button>x</button></Modal>);
    await user.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not call onClose when the panel itself is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Modal onClose={onClose} panelClassName="max-w-md"><button>inside</button></Modal>);
    await user.click(screen.getByText('inside'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does not close on backdrop click when closeOnBackdrop is false', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Modal onClose={onClose} panelClassName="max-w-md" closeOnBackdrop={false}>
        <button>x</button>
      </Modal>
    );
    await user.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<Modal onClose={onClose} panelClassName="max-w-md"><button>x</button></Modal>);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not close on Escape when closeOnEscape is false', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Modal onClose={onClose} panelClassName="max-w-md" closeOnEscape={false}>
        <button>x</button>
      </Modal>
    );
    await user.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('routes Escape only to the topmost modal', async () => {
    const user = userEvent.setup();
    const outer = vi.fn();
    const inner = vi.fn();
    render(
      <>
        <Modal onClose={outer} panelClassName="max-w-md"><button>outer</button></Modal>
        <Modal onClose={inner} panelClassName="max-w-sm" layer="nested"><button>inner</button></Modal>
      </>
    );
    await user.keyboard('{Escape}');
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
  });

  it('applies the z-index for the requested layer', () => {
    render(<Modal onClose={() => {}} panelClassName="max-w-md" layer="nested"><button>x</button></Modal>);
    expect(screen.getByTestId('modal-backdrop').className).toContain('z-[60]');
  });

  it('passes panelClassName through to the panel verbatim', () => {
    render(
      <Modal onClose={() => {}} panelClassName="w-full max-w-7xl flex flex-col h-[85vh]">
        <button>x</button>
      </Modal>
    );
    const cls = screen.getByRole('dialog').className;
    expect(cls).toContain('max-w-7xl');
    expect(cls).toContain('h-[85vh]');
  });
});
