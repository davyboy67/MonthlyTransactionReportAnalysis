import type { ReactNode } from 'react';
import { WispyLines, type WispTone } from '../../atoms/wispyLines/WispyLines';
import { InfoTip } from '../infoTip/InfoTip';
import './StatPill.css';

interface StatPillProps {
  label: string;
  value: ReactNode;
  subtitle?: ReactNode;
  /** Colours the decorative strands; omit for a neutral pill. */
  tone?: WispTone;
  /** A plain-language definition, shown from an info icon beside the label. */
  hint?: string;
}

/** One label/value group: render inside a `<dl>`. */
export function StatPill({ label, value, subtitle, tone, hint }: StatPillProps) {
  return (
    <div className="stat-pill">
      {tone && <WispyLines tone={tone} />}
      <dt className="stat-pill__label">
        {label}
        {hint && <InfoTip topic={label}>{hint}</InfoTip>}
      </dt>
      <dd className="stat-pill__body">
        <span className="stat-pill__value">{value}</span>
        {subtitle && <span className="stat-pill__subtitle">{subtitle}</span>}
      </dd>
    </div>
  );
}
