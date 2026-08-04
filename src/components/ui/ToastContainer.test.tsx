import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ToastProvider, useToast } from '../../context/ToastContext';
import ToastContainer from './ToastContainer';

afterEach(cleanup);

function Trigger({
  message,
  type,
  action,
}: {
  message: string;
  type: 'success' | 'error' | 'info';
  action?: { label: string; onClick: () => void };
}) {
  const showToast = useToast();
  return (
    <button onClick={() => showToast(message, type, action)}>show</button>
  );
}

function Wrapper({
  message,
  type,
  action,
}: {
  message: string;
  type: 'success' | 'error' | 'info';
  action?: { label: string; onClick: () => void };
}) {
  return (
    <ToastProvider>
      <Trigger message={message} type={type} action={action} />
      <ToastContainer />
    </ToastProvider>
  );
}

describe('ToastContainer', () => {
  it('renders success toast', () => {
    render(<Wrapper message="OK" type="success" />);
    fireEvent.click(screen.getByText('show'));
    expect(screen.getByText('OK')).toBeTruthy();
  });

  // B-26: showToast used to default to 'error', so a success was drawn with the
  // AlertCircle icon and a red border. The default is gone — this pins the
  // rendering the caller now has to ask for explicitly.
  it('a success toast carries the check icon, never the error one', () => {
    render(<Wrapper message="Saved" type="success" />);
    fireEvent.click(screen.getByText('show'));
    const toast = screen.getByText('Saved').parentElement!;
    expect(toast.querySelector('.lucide-circle-check-big')).not.toBeNull();
    expect(toast.querySelector('.lucide-circle-alert')).toBeNull();
  });

  it('an error toast carries the alert icon', () => {
    render(<Wrapper message="Boom" type="error" />);
    fireEvent.click(screen.getByText('show'));
    const toast = screen.getByText('Boom').parentElement!;
    expect(toast.querySelector('.lucide-circle-alert')).not.toBeNull();
  });

  it('renders info toast', () => {
    render(<Wrapper message="Info" type="info" />);
    fireEvent.click(screen.getByText('show'));
    expect(screen.getByText('Info')).toBeTruthy();
  });

  it('renders action button and calls handler', () => {
    const onClick = vi.fn();
    render(
      <Wrapper
        message="Update"
        type="info"
        action={{ label: 'Neu laden', onClick }}
      />
    );
    fireEvent.click(screen.getByText('show'));
    const actionBtn = screen.getByRole('button', { name: 'Neu laden' });
    fireEvent.click(actionBtn);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('dismisses after action button click', () => {
    const onClick = vi.fn();
    render(
      <Wrapper
        message="Update"
        type="info"
        action={{ label: 'Neu laden', onClick }}
      />
    );
    fireEvent.click(screen.getByText('show'));
    fireEvent.click(screen.getByRole('button', { name: 'Neu laden' }));
    expect(screen.queryByText('Update')).toBeNull();
  });
});
