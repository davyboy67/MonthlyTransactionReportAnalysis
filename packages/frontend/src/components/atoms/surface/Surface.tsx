import type { CSSProperties, ElementType, HTMLAttributes } from 'react';
import { useReveal } from '../../../hooks/useReveal';
import './Surface.css';

interface SurfaceProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  /** Fades and lifts the card in the first time it scrolls into view. */
  reveal?: boolean;
  /** Position in a sequence of revealed items; each step starts --stagger-step later. */
  revealIndex?: number;
}

export function Surface({ className, as: Tag = 'div', reveal, revealIndex, style, ...rest }: SurfaceProps) {
  const { ref } = useReveal<HTMLElement>();
  const cls = `surface${className ? ` ${className}` : ''}`;
  const sequenced = revealIndex ? ({ ...style, '--reveal-index': revealIndex } as CSSProperties) : style;
  return (
    <Tag
      className={cls}
      ref={reveal ? ref : undefined}
      data-reveal={reveal || undefined}
      style={sequenced}
      {...rest}
    />
  );
}
