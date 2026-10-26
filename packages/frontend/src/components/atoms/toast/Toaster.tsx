import { useSyncExternalStore } from 'react';
import { X } from '@phosphor-icons/react';
import { dismissToast, getToasts, subscribe } from './toastStore';
import './Toaster.css';

export function Toaster() {
  const toasts = useSyncExternalStore(subscribe, getToasts);

  return (
    <div className="toaster" aria-live="polite">
      {toasts.map(toast => (
        <div
          key={toast.id}
          className={`toast toast--${toast.kind}`}
          role={toast.kind === 'error' ? 'alert' : undefined}
        >
          <span className="toast__message">{toast.message}</span>
          <button
            className="toast__dismiss"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
