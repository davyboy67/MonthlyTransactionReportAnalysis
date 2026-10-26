export type ToastKind = 'success' | 'error';

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

const TOAST_DURATION_MS = 5000;

const listeners = new Set<() => void>();
let toasts: Toast[] = [];
let nextId = 1;

function setToasts(next: Toast[]): void {
  toasts = next;
  listeners.forEach(fn => fn());
}

export function dismissToast(id: number): void {
  setToasts(toasts.filter(t => t.id !== id));
}

export function showToast(kind: ToastKind, message: string): void {
  const id = nextId++;
  setToasts([...toasts, { id, kind, message }]);
  setTimeout(() => dismissToast(id), TOAST_DURATION_MS);
}

export function getToasts(): Toast[] {
  return toasts;
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
