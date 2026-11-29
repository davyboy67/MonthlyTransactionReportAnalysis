import { cloneElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { HTMLAttributes, ReactElement, ReactNode, Ref, SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import './Tooltip.css';

const OPEN_DELAY_MS = 300;
const GAP_PX = 8;
const EDGE_PX = 8;

type TriggerProps = HTMLAttributes<HTMLElement> & { ref?: Ref<HTMLElement> };

interface TooltipProps {
  content: ReactNode;
  /** One element; it keeps its own label, the tooltip is visual only. */
  children: ReactElement<TriggerProps>;
  /** Shows only when the child's text is cut off with an ellipsis. */
  onlyWhenTruncated?: boolean;
  /** Also opens and closes on click, which is how touch screens reach it. */
  toggleOnClick?: boolean;
}

function setRef<T>(ref: Ref<T> | undefined, value: T) {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}

function chain<E extends SyntheticEvent>(theirs: ((event: E) => void) | undefined, ours: (event: E) => void) {
  return (event: E) => {
    theirs?.(event);
    ours(event);
  };
}

export function Tooltip({ content, children, onlyWhenTruncated, toggleOnClick }: TooltipProps) {
  const triggerRef = useRef<HTMLElement | null>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const timer = useRef(0);
  const [open, setOpen] = useState(false);

  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setOpen(false);
  }, []);

  const openNow = () => {
    window.clearTimeout(timer.current);
    const trigger = triggerRef.current;
    if (!trigger) return;
    if (onlyWhenTruncated && trigger.scrollWidth <= trigger.clientWidth) return;
    setOpen(true);
  };

  const openSoon = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(openNow, OPEN_DELAY_MS);
  };

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!open || !trigger || !tip) return;
    const anchor = trigger.getBoundingClientRect();
    const { width, height } = tip.getBoundingClientRect();
    const fitsAbove = anchor.top - GAP_PX - height >= EDGE_PX;
    const centred = anchor.left + anchor.width / 2 - width / 2;
    tip.style.top = `${fitsAbove ? anchor.top - GAP_PX - height : anchor.bottom + GAP_PX}px`;
    tip.style.left = `${Math.min(Math.max(centred, EDGE_PX), window.innerWidth - width - EDGE_PX)}px`;
    tip.dataset.placement = fitsAbove ? 'top' : 'bottom';
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (toggleOnClick && triggerRef.current?.contains(event.target as Node)) return;
      close();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', close, true);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', close, true);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open, close, toggleOnClick]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const { ref: childRef, onPointerEnter, onPointerLeave, onFocus, onBlur, onClick } = children.props;

  const trigger = cloneElement(children, {
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node;
      setRef(childRef, node);
    },
    onPointerEnter: chain(onPointerEnter, event => {
      if (event.pointerType === 'mouse') openSoon();
    }),
    onPointerLeave: chain(onPointerLeave, close),
    onFocus: chain(onFocus, openSoon),
    onBlur: chain(onBlur, close),
    onClick: toggleOnClick ? chain(onClick, () => (open ? close() : openNow())) : onClick,
  });

  return (
    <>
      {trigger}
      {open &&
        createPortal(
          <span ref={tipRef} className="tooltip" aria-hidden="true">
            {content}
          </span>,
          document.body
        )}
    </>
  );
}
