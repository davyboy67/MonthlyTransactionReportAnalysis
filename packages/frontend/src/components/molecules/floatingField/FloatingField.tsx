import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import './FloatingField.css';

interface FloatingFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'placeholder'> {
  label: string;
  /** A control shown inside the field on the right, e.g. a Show button. */
  trailing?: ReactNode;
}

/** A text input whose label sits inside it and floats up once it has focus or a value. */
export function FloatingField({ label, trailing, id, ...input }: FloatingFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div className={`floating-field${trailing ? ' floating-field--trailing' : ''}`}>
      {/* A single space keeps :placeholder-shown usable as the "is empty" test. */}
      <input id={inputId} className="floating-field__input" placeholder=" " {...input} />
      <label htmlFor={inputId} className="floating-field__label">
        {label}
      </label>
      {trailing && <div className="floating-field__trailing">{trailing}</div>}
    </div>
  );
}
