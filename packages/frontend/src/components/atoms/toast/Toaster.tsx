import { useSyncExternalStore } from 'react';
import { IconX } from '@tabler/icons-react';
import { Icon } from '../icon/Icon';
import { Tooltip } from '../tooltip/Tooltip';
import type { Tone } from '../../../styles/tone';
import { dismissToast, getToasts, subscribe, type ToastKind } from './toastStore';
import './Toaster.css';

const TONE: Record<ToastKind, Tone> = { success: 'income', error: 'expenses' };

export function Toaster() {
  const toasts = useSyncExternalStore(subscribe, getToasts);

  return (
    <div className="toaster" aria-live="polite">
      {toasts.map(toast => (
        <div key={toast.id} className="toast" data-tone={TONE[toast.kind]}>
          <span className="toast__message">{toast.message}</span>
          <Tooltip content="Dismiss">
            <button
              className="toast__dismiss"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <Icon icon={IconX} size={16} />
            </button>
          </Tooltip>
        </div>
      ))}
    </div>
  );
}
