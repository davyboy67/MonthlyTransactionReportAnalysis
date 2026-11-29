import type { HTMLAttributes } from 'react';
import type { Tone } from '../../../styles/tone';
import './Badge.css';

interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone: Tone;
}

export function Badge({ tone, className, ...rest }: BadgeProps) {
  return <span className={`badge${className ? ` ${className}` : ''}`} data-tone={tone} {...rest} />;
}
