import { createContext, useContext, useState, useCallback, useRef } from 'react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface Toast {
  id: number;
  message: string;
  type: ToastType;
  action?: ToastAction;
}

interface ToastContextValue {
  /** `type` is deliberately required: it used to default to `'error'`, so a
   *  forgotten argument silently rendered a success as a failure (B-26). The
   *  compiler is the guard now — there is no safe default. */
  showToast: (message: string, type: ToastType, action?: ToastAction) => void;
  toasts: Toast[];
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let nextId = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType, action?: ToastAction) => {
      const id = nextId++;
      setToasts((prev) => [...prev, { id, message, type, action }]);
      // Toasts with action buttons are persistent — user must dismiss manually
      if (!action) {
        const timer = setTimeout(() => dismiss(id), 4000);
        timers.current.set(id, timer);
      }
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ showToast, toasts, dismiss }}>
      {children}
    </ToastContext.Provider>
  );
}

export function useToast(): (message: string, type: ToastType, action?: ToastAction) => void {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx.showToast;
}

export function useToasts(): Pick<ToastContextValue, 'toasts' | 'dismiss'> {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToasts must be used inside ToastProvider');
  return { toasts: ctx.toasts, dismiss: ctx.dismiss };
}
