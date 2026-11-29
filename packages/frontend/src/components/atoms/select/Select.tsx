import type { SelectHTMLAttributes } from 'react';
import { IconChevronDown } from '@tabler/icons-react';
import { Icon } from '../icon/Icon';
import './Select.css';

/** `className` styles the wrapper, so callers can set its width or state. */
export function Select({ className, children, ...select }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`select${className ? ` ${className}` : ''}`}>
      <select className="select__control" {...select}>
        {children}
      </select>
      <Icon icon={IconChevronDown} size={16} className="select__icon" />
    </span>
  );
}
